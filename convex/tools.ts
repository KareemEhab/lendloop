import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { isOnLoan } from "./lib/availability";
import { todayUtc } from "./lib/dates";
import {
  categoryValidator,
  conditionValidator,
  TOOL_LIMITS,
} from "./lib/domain";
import { fail } from "./lib/errors";
import { enforceLimit } from "./lib/rateLimits";
import { cancelPendingAndDelete } from "./lib/removeTool";
import { checkToolText } from "./lib/toolRules";

// The public list stops after this many tools, and looks at no more than
// MAX_SCANNED to find them, so a signed-out visitor can never cause a big read.
const PUBLIC_LIMIT = 60;
const MAX_SCANNED = 200;

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

const myToolValidator = v.object({
  _id: v.id("tools"),
  _creationTime: v.number(),
  ...toolFields,
  isAvailable: v.boolean(),
});

const boardToolValidator = v.object({
  _id: v.id("tools"),
  _creationTime: v.number(),
  ...toolFields,
  isAvailable: v.boolean(),
  isMine: v.boolean(),
  owner: v.object({ name: v.string(), isTrustedLender: v.boolean() }),
});

// Trims the text and refuses it with a plain message when it breaks a rule.
function cleanToolText<T extends { name: string; description: string }>(
  fields: T,
): T {
  const errors = checkToolText(fields);
  const message = errors.name ?? errors.description;
  if (message) fail("INVALID", message);
  return {
    ...fields,
    name: fields.name.trim(),
    description: fields.description.trim(),
  };
}

// Loads a tool for a change. Someone else's tool is FORBIDDEN, admins included.
async function loadOwnedTool(
  ctx: QueryCtx,
  toolId: Doc<"tools">["_id"],
  userId: Doc<"users">["_id"],
): Promise<Doc<"tools">> {
  const tool = await ctx.db.get(toolId);
  if (tool === null) fail("NOT_FOUND", "That tool does not exist.");
  if (tool.ownerId !== userId) {
    fail("FORBIDDEN", "Only the owner can change this tool.");
  }
  return tool;
}

export const listPublic = query({
  args: {},
  returns: v.array(
    v.object({ name: v.string(), category: categoryValidator }),
  ),
  handler: async (ctx) => {
    const today = todayUtc();
    const visible: { name: string; category: Doc<"tools">["category"] }[] = [];
    let scanned = 0;
    for await (const tool of ctx.db.query("tools").order("desc")) {
      if (visible.length === PUBLIC_LIMIT || ++scanned > MAX_SCANNED) break;
      if (!(await isOnLoan(ctx, tool._id, today))) {
        visible.push({ name: tool.name, category: tool.category });
      }
    }
    return visible;
  },
});

export const list = query({
  args: {
    category: v.optional(categoryValidator),
    paginationOpts: paginationOptsValidator,
  },
  returns: paginationResultValidator(boardToolValidator),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const today = todayUtc();
    const { category } = args;

    const tools = category
      ? ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", category))
      : ctx.db.query("tools");
    const result = await tools.order("desc").paginate(args.paginationOpts);

    const owners = new Map<string, Doc<"users"> | null>();
    const page = [];
    for (const tool of result.page) {
      if (!owners.has(tool.ownerId)) {
        owners.set(tool.ownerId, await ctx.db.get(tool.ownerId));
      }
      const owner = owners.get(tool.ownerId);
      page.push({
        _id: tool._id,
        _creationTime: tool._creationTime,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        isAvailable: !(await isOnLoan(ctx, tool._id, today)),
        isMine: tool.ownerId === me._id,
        owner: {
          name: owner?.name ?? "A neighbor",
          isTrustedLender: owner?.isTrustedLender ?? false,
        },
      });
    }
    return { ...result, page };
  },
});

export const listMine = query({
  args: {},
  returns: v.array(myToolValidator),
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const today = todayUtc();
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(TOOL_LIMITS.maxListingsPerUser);
    return Promise.all(
      tools.map(async (tool) => ({
        _id: tool._id,
        _creationTime: tool._creationTime,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        isAvailable: !(await isOnLoan(ctx, tool._id, today)),
      })),
    );
  },
});

export const create = mutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    await enforceLimit(ctx, "createListing", me);
    const fields = cleanToolText(args);

    const mine = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .take(TOOL_LIMITS.maxListingsPerUser);
    if (mine.length >= TOOL_LIMITS.maxListingsPerUser) {
      fail(
        "CONFLICT",
        `You can list up to ${TOOL_LIMITS.maxListingsPerUser} tools. Remove one first.`,
      );
    }
    return ctx.db.insert("tools", { ownerId: me._id, ...fields });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.optional(v.string()),
    category: v.optional(categoryValidator),
    condition: v.optional(conditionValidator),
    description: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    await enforceLimit(ctx, "editListing", me);
    const tool = await loadOwnedTool(ctx, args.toolId, me._id);
    const fields = cleanToolText({
      name: args.name ?? tool.name,
      category: args.category ?? tool.category,
      condition: args.condition ?? tool.condition,
      description: args.description ?? tool.description,
    });
    await ctx.db.patch(tool._id, fields);
    return null;
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    await enforceLimit(ctx, "editListing", me);
    const tool = await loadOwnedTool(ctx, args.toolId, me._id);
    const active = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "approved"),
      )
      .first();
    if (active !== null) {
      fail("CONFLICT", "This tool is lent out. Mark it as returned first.");
    }
    await cancelPendingAndDelete(ctx, tool);
    return null;
  },
});
