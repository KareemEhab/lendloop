# 005 Signed integration (Convex side)

**Stories:** US-16 to US-20

## 1. Signatures

The same scheme is used in both directions, with a **different secret each way**:

| Direction | Secret |
|---|---|
| Convex → n8n | `CONVEX_TO_N8N_SECRET` |
| n8n → Convex | `N8N_TO_CONVEX_SECRET` |

- `X-LendLoop-Timestamp`: Unix time in seconds.
- `X-LendLoop-Signature`: `v1=` + lowercase hex HMAC-SHA256 of `{timestamp}.{path}.{raw body}`.
- `path` is fixed per endpoint (`/n8n/reminders/claim`, or `/loan-events` for the webhook), so a signature for one endpoint is useless on another.
- The receiver signs the **raw** body, compares in constant time, and refuses timestamps more than 300 seconds away. Any failure is `401` with an empty body.
- A missing or short (under 32 characters) secret refuses everything.
- Bodies over 10 KB are refused with `413`.

Inside the 5-minute window a captured call could be replayed. That is harmless, because every write is idempotent.

## 2. Deliveries

Table **deliveries**: one row per message a person should receive.

`key` (unique, checked in the mutation), `kind: "notification" | "reminder"`, `type` (`loan.created`, `loan.approved`, `loan.declined`, `loan.cancelled`, `loan.returned`, `loan.overdue`), `loanId`, `recipientId`, `status`, `dispatchAttempts`, `claimedUntil?`, `claimId?`, `sentAt?`, `errorCode?`, `updatedAt`. Indexes `by_key`, `by_loan`, `by_status_updatedAt`.

- Notification key: `{loanId}:{type}`. Each state happens once per loan, so this is unique.
- Reminder key: `reminder:{loanId}:{YYYY-MM-DD}`.

```
queued → dispatched → claimed → sent
   └────────┴────────────┴────→ failed → queued (admin retry)
```

`sent` is final.

## 3. Sending an event

1. `transitionLoan` inserts the `queued` row in the **same mutation** as the state change, then schedules `internal.deliveries.dispatch`. A change cannot be saved without its event, or the other way round.
2. `dispatch` (internal action) POSTs to `N8N_WEBHOOK_URL`, signed, with a 10-second timeout:
   `{ eventId, type, toolName, startDate, endDate, recipient: { name, email } }`. `eventId` is the key. Nothing else is sent.
3. `2xx` → `dispatched`. Network errors, timeouts, `429` and `5xx` are retried after 10s, 1m, 5m and 30m, then `failed`. Any other `4xx` fails at once.
4. A cron job every 10 minutes sends again anything stuck in `dispatched`, or `claimed` with an expired lease, for over 30 minutes, within the same attempt limit. Otherwise it becomes `failed`. It also picks up anything `queued` for over an hour: actions run at most once, so one that dies mid-send would otherwise wait forever. Reminders are not re-sent by Convex: a stuck one becomes `failed`, and the next reminder run picks it up.

## 4. HTTP endpoints (`convex/http.ts`)

All are `POST`, signed, JSON, with strictly checked bodies (`400` on a bad shape).

| Path | Body | Reply |
|---|---|---|
| `/n8n/loans/overdue` | `{}` | `{ date, loans: [{ loanId, toolName, endDate, daysOverdue, borrower: { name, email } }], truncated }` |
| `/n8n/notifications/claim` | `{ eventId, claimId }` | `{ claimed }` |
| `/n8n/reminders/claim` | `{ loanId, date, claimId }` | `{ claimed, eventId }` |
| `/n8n/deliveries/result` | `{ eventId, claimId, status: "sent" \| "failed", errorCode? }` | `{ ok: true }` |
| `/n8n/failures` | `{ workflow, executionId, errorCode, eventId? }` | `{ ok: true }` |

- **Claim** is what prevents duplicates. It succeeds only if the delivery is not `sent` and has no live claim by someone else. It lasts 10 minutes. A `failed` delivery can be claimed, so running the reminders again on the same day retries the ones that failed. The same `claimId` claiming again succeeds. Two runs cannot both claim, because Convex mutations are serialized.
- `reminders/claim` creates the row when needed, and refuses if the loan is no longer overdue or `date` is not today (UTC).
- `deliveries/result` is accepted only from the current `claimId`. Reporting `sent` twice is fine. `failed` never overwrites `sent`, but `sent` does replace `failed` for the same claim: the email went out, so showing a failure would invite a duplicate retry.
- `loans/overdue` leaves out loans already reminded today and returns 100 at most. `truncated: true` says there were more.
- `errorCode` is one of a short fixed list (`SEND_FAILED`, `NO_EMAIL`, `BAD_RESPONSE`, `WORKFLOW_ERROR`, `TRUNCATED`, `UNREACHABLE`, `REJECTED`, `TIMED_OUT`). Free text is refused, so personal data cannot leak into failure records.

Table **automationFailures**: `workflow`, `executionId`, `errorCode`, `deliveryId?`, `createdAt`. Unique per `workflow` + `executionId`.

**Honest limit:** if n8n sends an email and then stops before reporting it, the message can be sent again once the claim expires. Email has no exactly-once delivery. We choose a rare repeat over a lost message.

## 5. Admin screen

The Automation tab shows failed deliveries and workflow failures, with no emails. "Retry" (`admin.retryDelivery`) puts a failed notification back in the queue.

## Acceptance checks

- Signature: valid accepted; wrong secret, changed body, changed path, old or future timestamp, missing header and missing secret all refused.
- Each state change creates exactly one delivery for the right person.
- Retries follow the schedule with fake timers, and `4xx` stops at once.
- Two claims: one wins. After `sent`, every claim is refused.
- Repeating each endpoint call leaves the same data.
- The webhook body has exactly the listed keys.
- A bad signature changes nothing in the database.
- A delivery left `queued` by a dead action is sent again by the cron job.
- A failed reminder can be claimed again the same day. A late `sent` from the same claim replaces `failed`.
