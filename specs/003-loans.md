# 003 Loans

**Stories:** US-08, US-09, US-11, US-12

## State changes (`convex/loans.ts`)

| Function | From → to | Who |
|---|---|---|
| `request({ toolId, startDate, endDate })` | → `pending` | any user except the owner |
| `approve({ loanId })` | `pending` → `approved` | lender |
| `decline({ loanId })` | `pending` → `declined` | lender |
| `cancel({ loanId })` | `pending` → `cancelled` | borrower |
| `markReturned({ loanId })` | `approved` → `returned` | lender |

Anything else is `CONFLICT`. Admins get no extra rights here. All changes go through one helper, `transitionLoan`, so spec 005 has a single place to add events.

**Rules**
- Dates are real calendar days as `YYYY-MM-DD` (`2026-02-30` is refused). Start is today or later, end is on or after start, at most 30 days counting both ends.
- Ranges include both ends: a loan ending on the 10th blocks one starting on the 10th.
- `request` and `approve` both refuse dates that overlap an approved loan, or any approved loan that is overdue (BR-5).
- `approve` refuses a request whose end date has passed.
- One pending request per borrower per tool.
- `markReturned` is allowed only once the loan has started.
- Approving one request leaves overlapping pending ones pending; approving them later is refused.

**Queries**
- `listMyRequests({ paginationOpts })`: the caller as borrower, with the lender's name.
- `listIncoming({ paginationOpts })`: the caller as lender, with the borrower's name.
- Both return `status` and `isOverdue`, and never emails.

## Screens

- Board card: "Request" opens a form with two date fields. My own tools show "Your listing" instead.
- `/requests`: mine, with cancel.
- `/incoming`: approve, decline, mark as returned.
- Server errors appear in plain words next to the action. Buttons are disabled while saving.

## Acceptance checks

- Every allowed change works, and every other from/to pair is refused.
- Each function is refused for signed-out people, strangers, the wrong party, and admins who are not a party.
- Overlap: before, after, touching, inside, around, and overdue.
- 30 days is accepted and 31 refused. Yesterday is refused.
- After `markReturned` the tool is available again.
