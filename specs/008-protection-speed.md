# 008 Protection and speed

**Stories:** US-22, US-23, US-24. **Build right after 002**, so later specs use it from the start.

Ideas come from an earlier project of the author's (per-caller limits, shared security headers, append-only audit log), adapted to Convex instead of copied.

## 1. Rate limits

Official component `@convex-dev/rate-limiter`, defined once in `convex/lib/rateLimits.ts`, counted **per signed-in user**.

| Limit | Used by | Allowance |
|---|---|---|
| `createListing` | `tools.create` | 20 an hour |
| `editListing` | `tools.update`, `tools.remove` | 60 an hour |
| `requestLoan` | `loans.request` | 10 an hour |
| `changeLoan` | approve, decline, cancel, return | 60 an hour |
| `adminAction` | admin mutations | 120 an hour |

- `requestLoan` is the strictest because each request emails someone: without it, one account could flood a neighbor's inbox. A second limit, `requestPerLender` (5 a day per borrower and lender pair), stops request-and-cancel loops against one person.
- `requireUser` runs first, then the limit, then the work.
- Over the limit: `ConvexError({ code: "RATE_LIMITED", message, retryAfterSeconds })`. The screen says when to try again.
- The limiter fails closed: if it breaks, writes stop and reading still works.

**Deliberately not done**
- *Per-IP limits in Convex.* Queries and mutations do not see a trustworthy IP. Sign-up and sign-in abuse is handled by Clerk's bot and brute-force protection. Network floods belong to the host's firewall (see `docs/PRODUCTION.md`).
- *Counting bad signatures on the n8n endpoints.* Counting needs a database write per bad call, which would make an attack more expensive for us than for the attacker. Checking the signature first and stopping costs almost nothing.
- *A CSRF check.* Convex calls carry a token in a header or WebSocket message, never a cookie, so another site has nothing to ride on.

## 2. Security headers

- Content-Security-Policy through `clerkMiddleware({ contentSecurityPolicy: … })`, strict with a nonce, allowing only this site, Clerk and the Convex deployment. `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`.
- In `next.config.ts`: `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` with everything unused switched off, `X-Frame-Options: DENY`, HSTS in production. `poweredByHeader: false`.

## 3. Audit log

Table **auditLog**: `actorId | null`, `action`, `targetId`, `detail?` (a fixed value such as `trusted` or `untrusted`), `at`. Written in the same mutation as the action. Actions: `role.changed`, `listing.removed`, `lender.trust_changed`, `delivery.retried`. A change made from the CLI has no actor and shows as "Operator".

No function updates or deletes rows. Admins read it in a History tab (`admin.listAudit`, paginated). No free text, emails or names are stored.

## 4. Caching and React

Convex queries are live: the server pushes changes and the client already de-duplicates them. Caching is added only where it does something Convex does not.

- **TanStack Query**, through the official `@convex-dev/react-query` adapter:
  - single-result queries (`users.me`, `tools.listMine`, `loans.activity`), kept for 5 minutes after leaving a page, so moving between tabs shows data at once;
  - every mutation, for one consistent way to show saving and error states.
  - No `invalidateQueries`: Convex pushes new results.
- **Paginated lists stay on Convex's `usePaginatedQuery`**, because the adapter does not support pagination. Both share one Convex connection.
- The cache is cleared when the signed-in user changes, so one person never sees another's data on a shared computer.
- **Public page:** the tool list is cached on the server for 30 seconds and shared by all visitors. A burst of traffic reaches Convex about twice a minute, not once per visitor. Nothing personal is in it.
- **React Compiler** is on, so there is no hand-written `useMemo`, `useCallback` or `memo`.
- Dialogs and admin tabs are loaded when opened, if that measurably shrinks the first load. Otherwise leave them.

## Acceptance checks

- The 21st listing in an hour is refused with `RATE_LIMITED` and allowed later (fake timers). One user's limit does not affect another.
- A refused action does not use up allowance or change data.
- Headers are present on `/` and `/board`, and the browser console shows no CSP errors.
- Each admin action writes exactly one audit row; a refused one writes none. No public function can change the log.
- Signing out and in as someone else shows none of the first person's data.

## Decision made while building

A strict CSP needs a fresh nonce on every page, and a pre-built page cannot carry one: its scripts were blocked and the page never became interactive. **We chose the strict policy over pre-built pages.** Every page now renders per request. The 30-second shared cache still keeps the public page from querying Convex for each visitor, so the cost is a few milliseconds of rendering, not database load. The other choice, allowing inline scripts without a nonce, would weaken the main protection against injected scripts.
