# 004 Admin

**Stories:** US-13, US-14, US-15

## Functions (`convex/admin.ts`), all start with `requireAdmin`

- `removeListing({ toolId })`: cancels pending requests and deletes the tool. Allowed during an active loan: the loan record stays and the lender can still mark it returned.
- `listLoans({ status?, paginationOpts })`: tool, lender, borrower, dates, status, `isOverdue`. Names only, no emails.
- `listLenders({ paginationOpts })`: people with their trusted state. No emails.
- `setTrustedLender({ userId, isTrusted })`.

## Screens

`/admin` with tabs for Loans, Lenders and (spec 005) Automation. On the board, admins also see "Remove listing". Non-admins who open `/admin` get a plain "not available" page, and the link is hidden from them.

## Acceptance checks

- Every function refuses users and signed-out callers.
- Removing a listing keeps its approved loan, which can still be returned.
- The badge appears on and disappears from the board when trust changes.
