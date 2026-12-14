import type { AuthConfig } from "convex/server";

const domain = process.env.CLERK_FRONTEND_API_URL;
if (!domain) {
  throw new Error(
    "Set CLERK_FRONTEND_API_URL: npx convex env set CLERK_FRONTEND_API_URL <url>",
  );
}

// Convex trusts tokens signed by this Clerk instance. The application id must
// match the audience of the token Clerk issues for Convex.
const authConfig = {
  providers: [{ domain, applicationID: "convex" }],
} satisfies AuthConfig;

export default authConfig;
