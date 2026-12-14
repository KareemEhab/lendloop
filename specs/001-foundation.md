# 001 Foundation, sign-in and roles

**Stories:** US-03, US-04

## Schema (`convex/schema.ts`)

**users**: `tokenIdentifier`, `name`, `email?`, `role: "user" | "admin"`, `isTrustedLender: boolean`. Index `by_token` on `tokenIdentifier`.

**tools**: `ownerId`, `name`, `category`, `condition`, `description`. Indexes `by_owner`, `by_category`.

**loans**: `toolId`, `toolName` (kept so history survives a deleted listing), `lenderId`, `borrowerId`, `startDate`, `endDate`, `status`. Indexes `by_tool_status`, `by_lender`, `by_borrower`, `by_status_endDate`.

Categories: `power-tools`, `hand-tools`, `garden`, `kitchen`, `camping`, `cleaning`, `other`. Conditions: `like-new`, `good`, `fair`. Statuses: `pending`, `approved`, `declined`, `cancelled`, `returned`. Each list is defined once in `convex/lib/domain.ts` and shared with the UI.

Spec 005 adds the automation tables.

## Behavior

- `convex/auth.config.ts` trusts the Clerk issuer in `CLERK_FRONTEND_API_URL`, with application id `convex`.
- `users.ensureCurrent` (mutation, no arguments): creates the caller's record from the verified token, or refreshes name and email. A new record is always `role: "user"`, `isTrustedLender: false`. Calling it again never changes role or trust.
- `users.me` (query): `{ name, role, isTrustedLender }`, or `null` when signed out or not created yet.
- `users.setRole` is an `internalMutation`, run with `npx convex run users:setRole`. It finds the user by email and fails if there is not exactly one match.
- `convex/lib/auth.ts`: `requireUser(ctx)`, `requireAdmin(ctx)`. Every non-public function calls one of them first.
- A token without an email is accepted. Missing email shows up later as a visible notification failure, not a broken sign-in.
- Next.js: Clerk provider around the Convex provider. Signed-in routes are in `src/app/(app)/`. Each page calls `await auth.protect()` itself, with a bare `clerkMiddleware()` in `proxy.ts`, which is what Clerk now recommends. A client gate calls `ensureCurrent` once, with loading and error states, before the pages render.

## Acceptance checks

- Two `ensureCurrent` calls leave one record.
- `ensureCurrent` on an admin keeps `admin`.
- `setRole` is not reachable through the public `api`.
- `requireUser` refuses signed-out callers; `requireAdmin` refuses users.
- The app builds and opens with placeholder environment values documented in `.env.example`.
