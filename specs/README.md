# LendLoop specs

Requirements live in [docs/RSD.md](../docs/RSD.md). Each spec turns a group of user stories into something buildable and testable. Build them in this order: 001, 002, 008, 003, 004, 005, 006, 007. Spec 009 applies to every screen along the way.

| Spec | Covers | Stories |
|---|---|---|
| [001 Foundation, sign-in and roles](001-foundation.md) | Project setup, schema, auth helpers | US-03, US-04 |
| [002 Tools](002-tools.md) | Public page, board, my listings | US-01, US-02, US-05, US-06, US-07, US-10 |
| [003 Loans](003-loans.md) | Requests, decisions, returns | US-08, US-09, US-11, US-12 |
| [004 Admin](004-admin.md) | Remove listings, all loans, trusted lenders | US-13, US-14, US-15 |
| [005 Signed integration](005-integration.md) | Outbox, signatures, HTTP endpoints | US-16 to US-20 (Convex side) |
| [006 n8n workflows](006-n8n.md) | Docker, three workflows | US-16 to US-20 (n8n side) |
| [007 Activity and docs](007-activity-docs.md) | Loan activity, README, production note | US-21 |
| [008 Protection and speed](008-protection-speed.md) | Rate limits, headers, audit log, caching | US-22 to US-24 |
| [009 Design and accessibility](009-design-accessibility.md) | Design quality, dark mode, WCAG 2.2 AA | US-25, US-26 |

## Rules for every spec

1. A spec is done when its acceptance checks pass and `npm run check` (typecheck, lint, tests) is green.
2. Permissions are enforced in Convex functions. The UI only hides what would be refused anyway.
3. Public functions validate `args` and declare `returns`. They never accept a user id, role or owner id for the caller.
4. Errors a person can cause are `ConvexError({ code, message })`. Codes: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `INVALID`, `CONFLICT`, `RATE_LIMITED`.
5. No `any`, no secrets in code, no emails or names in logs. Comments explain why, not what.
6. Keep it small. No library is added without a need a spec names.
