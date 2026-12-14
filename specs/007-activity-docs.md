# 007 Activity and documentation

**Stories:** US-21, deliverables

## Activity

`loans.activity({ loanId })`: the last 10 `sent` or `failed` deliveries as `{ type, status, at }`, for the lender, the borrower and admins. Anyone else gets `FORBIDDEN`. Shown on each loan as "Reminder sent 2 days ago", with the exact time available to screen readers and on hover. Borrowers and lenders see "Notification could not be sent" without technical details.

## Documentation

- `README.md`: what it is, setup in order (Convex, Clerk, n8n), every environment variable and where it goes, architecture diagram, how to try each workflow, tests, security and data-minimization decisions, known limits, how AI was used.
- `docs/PRODUCTION.md`: what would change for production.

## Acceptance checks

- Strangers cannot read a loan's activity.
- Following the README from a clean clone works.
- `npm run check`, `npm run check:workflows` and `npm run build` pass.
