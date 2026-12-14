import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import {
  parseEmpty,
  parseFailure,
  parseNotificationClaim,
  parseReminderClaim,
  parseResult,
} from "./lib/n8nBodies";
import {
  MAX_BODY_BYTES,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignature,
} from "./lib/signing";

const http = httpRouter();

const empty = (status: number) => new Response(null, { status });

// Every n8n endpoint goes through here, in this order, and stops at the first
// failure: size (413), signature over the raw body (401, empty), JSON and shape
// (400), then the work. Nothing is written before the signature is proven.
function signedRoute<T>(
  path: string,
  parse: (json: unknown) => T | null,
  run: (ctx: ActionCtx, body: T) => Promise<Response>,
) {
  http.route({
    path,
    method: "POST",
    handler: httpAction(async (ctx, request) => {
      const declared = Number(request.headers.get("content-length") ?? 0);
      if (declared > MAX_BODY_BYTES) return empty(413);
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) return empty(413);

      const valid = await verifySignature({
        secret: process.env.N8N_TO_CONVEX_SECRET,
        path,
        rawBody,
        timestampHeader: request.headers.get(TIMESTAMP_HEADER),
        signatureHeader: request.headers.get(SIGNATURE_HEADER),
      });
      if (!valid) return empty(401);

      let json: unknown;
      try {
        json = JSON.parse(rawBody);
      } catch {
        return empty(400);
      }
      const body = parse(json);
      if (body === null) return empty(400);
      return run(ctx, body);
    }),
  });
}

signedRoute("/n8n/loans/overdue", parseEmpty, async (ctx) =>
  Response.json(await ctx.runQuery(internal.deliveries.listOverdue, {})),
);

signedRoute("/n8n/notifications/claim", parseNotificationClaim, async (ctx, body) =>
  Response.json(await ctx.runMutation(internal.deliveries.claimNotification, body)),
);

signedRoute("/n8n/reminders/claim", parseReminderClaim, async (ctx, body) =>
  Response.json(await ctx.runMutation(internal.deliveries.claimReminder, body)),
);

// 409: the report did not come from the run that holds the claim. n8n treats
// that as an error, so it reaches the error workflow instead of vanishing.
signedRoute("/n8n/deliveries/result", parseResult, async (ctx, body) => {
  const result = await ctx.runMutation(internal.deliveries.reportResult, body);
  return Response.json(result, { status: result.ok ? 200 : 409 });
});

signedRoute("/n8n/failures", parseFailure, async (ctx, body) =>
  Response.json(await ctx.runMutation(internal.deliveries.recordFailure, body)),
);

export default http;
