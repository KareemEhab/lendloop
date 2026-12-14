# 002 Tools

**Stories:** US-01, US-02, US-05, US-06, US-07, US-10

## Functions (`convex/tools.ts`)

| Function | Who | Behavior |
|---|---|---|
| `listPublic` | anyone | Up to 60 newest tools that are not on loan, as `{ name, category }` and nothing else. |
| `list({ category?, paginationOpts })` | user | Paginated, newest first: tool fields, `isAvailable`, `isMine`, `owner: { name, isTrustedLender }`. No emails, no user ids. |
| `listMine` | user | The caller's tools with `isAvailable`. |
| `create({ name, category, condition, description })` | user | Owner is the caller. |
| `update({ toolId, ...fields })` | owner | |
| `remove({ toolId })` | owner | Refused with `CONFLICT` while any loan on it is `approved`. Cancels its pending requests, then deletes the record. |

- Text is trimmed. Name 2 to 80 characters, description 10 to 500.
- **On loan** means: a loan with `status = approved` and `startDate <= today` (UTC). One helper, `convex/lib/availability.ts`, decides this everywhere.
- Someone else's tool returns `FORBIDDEN`; a missing one returns `NOT_FOUND`.
- A person can have at most 100 listings.

## Screens

- `/` public: name, tagline, list of tools as name and category, and one button, "Sign in to lend or borrow" (or "Go to the board" when signed in). Rendered on the server.
- `/board`: cards with a category filter kept in the URL, availability shown in words, Trusted Lender badge, "Load more", empty and loading states.
- `/listings`: my tools, with add, edit and delete. Delete asks for confirmation.

Layout: minimal, light and dark, works from 360px up. Real labels, visible focus, errors tied to their fields, status never shown by color alone.

## Acceptance checks

- `listPublic` results have exactly the keys `name` and `category`.
- A tool on loan is missing from `listPublic` and `isAvailable: false` in `list`. An approved loan that starts in the future does not make it unavailable today.
- Signed-out callers are refused by every other function.
- A non-owner cannot update or remove. An admin cannot use `update` or `remove` on someone else's tool (admin removal is spec 004).
- Invalid text is refused on the server.

## Notes

- **"Today" in queries.** Availability depends on the server's date. A query left open past midnight UTC may show yesterday's answer until it next runs. That is acceptable for display, because every mutation checks again.

## Design direction: the shadow board

Workshops paint each tool's outline on the wall, so an empty outline shows what is missing. LendLoop uses that as its one bold idea: every tool has a silhouette for its category. **Available** tools are solid shapes hanging on the board. Tools **on loan** are only the painted outline. The words "Available" and "On loan" always appear too.

Everything around it stays quiet. Follow `.claude/skills/frontend-design` (plan first, written to `docs/DESIGN.md`) and check the result against `.claude/skills/web-design-guidelines`.
