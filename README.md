# LendLoop

A small tool-lending board for a neighborhood. People list tools they will lend, ask to borrow each other's tools for a date range, and get emails when something changes. A daily job reminds borrowers about overdue loans.

**Stack:** Next.js (App Router) and Tailwind, Clerk for sign-in, Convex for data and server logic, n8n (in Docker) for email automation. Mailpit catches the emails locally.

## What each role can do

| Role | Can do |
|---|---|
| Visitor | See the name and category of tools that are available. Sign in. Nothing else, and no owners or descriptions. |
| Member | List, edit and delete their own tools. Browse the board, filter by category, ask to borrow for up to 30 days. Follow and cancel their own requests. Approve, decline and mark returned on their own tools. Get emails on changes and a reminder when a loan is overdue. Open **Activity** under any of their loans to see what was sent. Light, dark or system theme. |
| Admin | Everything a member can, plus: remove any listing, see all loans, mark lenders as trusted, see failed emails and workflow failures and retry them, read the audit log. Admins cannot approve, decline or return other people's loans. |

Requirements and user stories: [docs/RSD.md](docs/RSD.md).

## Quick start

You need Node 22 and npm. For n8n you also need Docker. Run the steps in this order, from the repository folder. **Without a Clerk account** you can still do steps 1, 2 and 4 and everything under [Tests](#tests); see [What works without Clerk keys](#what-works-without-clerk-keys).

### 1. Install

```
npm ci
cp .env.example .env.local
```

`.env.example` holds placeholder Clerk keys, so the app builds and the public page opens with no account.

### 2. Convex (local, no account)

```
npx convex dev --once
```

When asked, choose **Start without an account (run Convex locally)**. This creates a local deployment (data in `.convex/`, ignored by git) and writes `CONVEX_DEPLOYMENT` and `NEXT_PUBLIC_CONVEX_SITE_URL` into `.env.local`. The first push stops with "Environment variable CLERK_FRONTEND_API_URL … was not set". That is expected. Set a placeholder, then start Convex and leave it running:

```
npx convex env set CLERK_FRONTEND_API_URL https://example.clerk.accounts.dev
npx convex dev
```

In a second terminal, start the site:

```
npm run dev
```

Open http://localhost:3000. You should see the tagline, a "Sign in to lend or borrow" button and "No tools are listed yet".

### 3. Clerk (needed to sign in)

1. Create an application at https://dashboard.clerk.com (email sign-in is enough).
2. **Integrations → Convex → Activate.** Copy the **Frontend API URL**, which looks like `https://your-name-00.clerk.accounts.dev`.
3. **Sessions → Customize session token.** Add the two claims Convex reads. LendLoop needs both to show names and to send email:
   ```json
   { "email": "{{user.primary_email_address}}", "name": "{{user.full_name}}" }
   ```
   Without `email`, sign-in works but every notification for that person fails with "The person has no email address". Without `name`, the person is shown as "Neighbor".
4. **API keys.** Put the publishable key (`pk_test_…`) and the secret key (`sk_test_…`) in `.env.local`, replacing the placeholders.
5. Point Convex at your Clerk application, then restart `npm run dev`:
   ```
   npx convex env set CLERK_FRONTEND_API_URL https://your-name-00.clerk.accounts.dev
   ```

This step has not been tested yet, and the dashboard menu names may differ. The claim names (`email`, `name`) and the application id `convex` come from `convex/auth.config.ts` and `convex/users.ts`.

### 4. n8n and the fake inbox

```
cp n8n/.env.example n8n/.env
```

Edit `n8n/.env` and replace the three `replace-with-…` values with random ones. Make each with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

The two secrets must differ from each other. Then give Convex the same secrets and the webhook address:

```
npx convex env set CONVEX_TO_N8N_SECRET <value from n8n/.env>
npx convex env set N8N_TO_CONVEX_SECRET <value from n8n/.env>
npx convex env set N8N_WEBHOOK_URL http://localhost:5678/webhook/loan-events
docker compose -f n8n/docker-compose.yml up -d
npm run n8n:setup
```

`n8n:setup` takes about a minute: it creates three credentials, imports and publishes the three workflows, and restarts n8n. Emails appear in Mailpit at http://localhost:8025. To open the n8n editor, go to http://localhost:5678 and create a local owner account (not needed for the setup). More in [n8n/README.md](n8n/README.md).

### 5. Make the first admin

Sign in to the app once, so your user exists. Then, with `npx convex dev` still running (or add `--prod` for a production deployment):

```
# Git Bash, macOS, Linux
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

```
# Windows PowerShell 5.1 needs the inner quotes escaped
npx convex run users:setRole '{\"email\":\"you@example.com\",\"role\":\"admin\"}'
```

Use the email you signed in with. Reload the app and an **Admin** link appears. `setRole` is an internal function: no screen or public function can change a role, and each change is written to the audit log as "Operator".

### What works without Clerk keys

With the placeholder keys from `.env.example`, these work, checked from a clean clone: install, local Convex, the public page (tagline, empty or filled tool list, theme switch, security headers), signed requests to Convex being refused with 401, n8n and Mailpit starting, all tests, `npm run build`. Signed-in screens redirect to `/sign-in`, which cannot load Clerk, so you cannot list or borrow anything until step 3 is done.

## Environment variables

| Name | Goes in | Secret? | What breaks without it |
|---|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` (`npx convex dev` writes it) | No | The app throws on load. |
| `CONVEX_DEPLOYMENT` | `.env.local` (written by Convex) | No, but local only | The Convex CLI does not know which deployment to use. |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` (written by Convex) | No | Nothing: the app does not read it. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | No | No sign-in. The placeholder lets the public page load. |
| `CLERK_SECRET_KEY` | `.env.local` | **Yes** | No sign-in (the server cannot check sessions). |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `.env.local` | No | Clerk sends people to its own hosted pages instead of `/sign-in`. |
| `CLERK_FRONTEND_API_URL` | Convex | No | Convex functions do not deploy, and nobody can sign in to Convex. |
| `N8N_WEBHOOK_URL` | Convex | No | Notifications fail at once with "n8n could not be reached, or is not set up" and show on the admin page. |
| `CONVEX_TO_N8N_SECRET` | Convex **and** `n8n/.env` | **Yes**, at least 32 characters | Convex cannot sign events (they fail), and n8n refuses them (401). |
| `N8N_TO_CONVEX_SECRET` | Convex **and** `n8n/.env` | **Yes**, at least 32 characters, different from the other | Every n8n call to Convex gets 401: no claims, no results, no reminders. |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | **Yes** | `docker compose` refuses to start. If you change it later, saved credentials cannot be read. |
| `N8N_CONTAINER` | shell, optional | No | Only for `npm run n8n:setup` and `n8n:export`, if the container is not named `lendloop-n8n-n8n-1`. |

The two `n8n/.env` secrets are read by `npm run n8n:setup` on your computer and stored in n8n's encrypted credentials. They are never passed to the n8n container as variables, and workflows cannot read environment variables. For Vercel and production values see [docs/DEPLOY.md](docs/DEPLOY.md).

## Architecture

```mermaid
flowchart LR
  B["Browser"] -->|"pages"| N["Next.js on Vercel"]
  B -->|"sign in"| C["Clerk"]
  B <-->|"live queries and mutations with Clerk token"| V["Convex: data, functions, cron"]
  V -->|"1. signed event, HMAC with secret A"| W["n8n: notification workflow"]
  W -->|"2. claim, then report, HMAC with secret B"| V
  W -->|"SMTP"| M["Mailpit (local) or mail provider"]
  R["n8n: daily reminder workflow"] -->|"overdue loans, claim, report"| V
  R -->|"SMTP"| M
  E["n8n: error workflow"] -->|"fixed error code"| V
```

**The path of one notification** (a lender approves a request):

1. The lender clicks **Approve**. The browser calls the `loans.approve` mutation with the Clerk token.
2. Convex checks who is calling, applies the rate limit, loads the loan, checks the caller is its lender and the change is allowed, and changes the status.
3. In the same mutation it inserts a `deliveries` row (`queued`, key `{loanId}:loan.approved`) and schedules the send. The change and its message are saved together or not at all.
4. `deliveries.dispatch` (an action) POSTs the event to n8n, signed with `X-LendLoop-Timestamp` and `X-LendLoop-Signature` (HMAC-SHA256 of `{timestamp}.{path}.{raw body}`). The body holds the event id, type, tool name, dates and the recipient's name and email, and nothing else. The call times out after 10 seconds.
5. The n8n workflow checks the timestamp is within 5 minutes and the signature matches (constant-time compare), answers `401` if not, otherwise `202`. Convex marks the row `dispatched`.
6. n8n signs a call to `/n8n/notifications/claim`. Only one run can win the claim, which lasts 10 minutes, so a repeated event sends nothing.
7. n8n sends the email (three tries) and signs a call to `/n8n/deliveries/result` with `sent`. The row becomes `sent`.
8. If something fails: network errors, timeouts, `429` and `5xx` are retried by Convex after 10 seconds, 1, 5 and 30 minutes; another `4xx` fails at once. A cron job every 10 minutes resends or fails anything stuck. A failed send, or a workflow that stops, ends as a `failed` row with a fixed error code and shows under **Admin → Automation**, where **Retry** puts it back in the queue.
9. Under the loan, **Activity** shows the sent and failed rows: "Approval sent to the borrower, 2 minutes ago".

Reminders work the same way, started by n8n each day at 08:00 UTC: it asks `/n8n/loans/overdue`, then claims, sends and reports one reminder per loan per UTC day.

**Activity loading.** Activity is not loaded with the list. A loan row has an "Activity" disclosure, and the query (`loans.activity`) runs only when someone opens it, through TanStack Query, with the same five-minute cache as other single-result queries (spec 008). A page of 15 loans therefore starts 15 fewer subscriptions. Relative times ("2 days ago") use `Intl.RelativeTimeFormat`, with the exact time in the `<time>` element, its tooltip and for screen readers. The server and first client render show the exact time, and the relative time appears after hydration, so they cannot mismatch.

## How to try each workflow

You need the stack from steps 1 to 4, Clerk working, and two accounts (use two browser profiles).

- **Request notification.** Account A adds a tool on **My listings**. Account B asks for it on **Board** (**Request**), choosing dates. Mailpit shows "New request for …" for A. A approves on **Incoming**. Mailpit shows the approval for B. Open **Activity** under the loan on either side.
- **Same event twice sends nothing.** Approving again is refused ("already approved"). The claim rules are tested in `convex/deliveries.test.ts` and `convex/http.test.ts`.
- **Overdue reminder.** The form refuses past dates, so make a loan overdue by editing its `endDate` to a past day in the Convex dashboard (`npx convex dashboard`, Data, `loans`). Then run the workflow: either open it in the n8n editor and use the manual trigger, or
  ```
  docker exec -e N8N_RUNNERS_BROKER_PORT=5690 lendloop-n8n-n8n-1 n8n execute --id=LLoverdue0000001
  ```
  Mailpit shows one reminder. Run it again: still one.
- **Force a failure, then retry.** Stop the inbox with `docker stop lendloop-n8n-mailpit-1`, then approve a request. After three tries the message fails. **Admin → Automation** lists it as "The email could not be sent." Start the inbox again (`docker start lendloop-n8n-mailpit-1`) and press **Retry**. The email arrives and the row leaves the list. A faster failure: `npx convex env remove N8N_WEBHOOK_URL`, approve a request, see "n8n could not be reached, or is not set up", set the variable again and press **Retry**.
- **A forged call is refused.** `curl -i -X POST http://127.0.0.1:3211/n8n/failures -d "{}"` answers `401` with an empty body.

## Security decisions

| Decision | Why |
|---|---|
| Every rule is enforced in Convex functions. The UI only hides what would be refused anyway. | A browser can be changed by anyone. |
| The caller comes from the verified token. No function accepts a user id, owner id or role. | A request cannot claim to be someone else. |
| Roles change only through an internal function run from the Convex CLI, and the change is audited. | There is nothing to attack from a browser. |
| Records are loaded first, then checked against the caller. Admins have no extra rights over other people's loans. | Matches the RSD. Strangers get `FORBIDDEN` or `NOT_FOUND`. |
| Both n8n directions are signed with HMAC-SHA256 over timestamp, path and raw body, with a **different secret each way**. The path is fixed per endpoint, timestamps older than 5 minutes are refused, comparison is constant-time, bodies over 10 KB are refused, a secret under 32 characters refuses everything. | A signature for one endpoint or one secret is useless elsewhere. Bad calls get an empty `401`. |
| Every write is idempotent: unique delivery keys, a claim with a lease, a final `sent` state. | Retries and replays inside the 5 minutes change nothing. |
| Redirects are not followed when Convex calls n8n. | A redirect could carry the signed body elsewhere. |
| Per-user rate limits on every write, strictest on loan requests, plus 5 a day per borrower and lender pair. The limiter fails closed. | Each request sends an email. One account must not flood a neighbor. |
| Strict Content-Security-Policy with a nonce, plus `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `nosniff` and HSTS in production. Every page is rendered per request. | A nonce cannot be baked into a pre-built page. We chose the strict policy over static pages (spec 008). |
| The audit log is append-only: no function updates or deletes a row. | Admin actions stay traceable. |
| The query cache is cleared when the signed-in user changes. | A shared computer never shows the last person's data. |
| n8n and Mailpit listen on `127.0.0.1` only. Docker images are pinned by digest. `$env` is blocked in workflows. | Nothing local is reachable from the network, and builds repeat. |
| `npm run check:workflows` fails if an exported workflow holds a secret or pinned data, or has no error workflow. | Exports are committed to a public repository. |

**Data minimization**

| Decision | Why |
|---|---|
| The public page returns exactly `name` and `category`: no ids, owner or description. A test checks the keys. | Visitors should not learn who owns what. |
| Browsers never receive an email address. Other people appear by name only. | NFR-2. |
| The webhook body holds only what the email needs. Only the recipient's own email is in it. | Each system gets the fields it needs. |
| Activity returns exactly `type`, `status` and `at`. A failure says only "Notification could not be sent". | Borrowers and lenders do not need error details. A test checks the keys. |
| Failure and audit records use fixed lists of codes. Free text is refused. | Names and emails cannot leak into them. |
| n8n does not keep successful runs (they contain an email). Failed runs are kept 7 days. | The shortest useful retention. |
| `deliveries` holds no email or name. The address is read only at the moment of sending. | Less personal data at rest. |

**Deliberately left out** (spec 008): per-IP limits inside Convex (functions do not see a trustworthy IP, and Clerk protects sign-in; network floods belong to the host's firewall), counting bad signatures (that would cost us a database write per bad call), and a CSRF check (Convex calls carry a token, not a cookie). Also not built: payments, chat, photos, maps and several neighborhoods (the RSD's non-goals), and account deletion (see [docs/PRODUCTION.md](docs/PRODUCTION.md)).

## Tests

| Command | What it does | Result of the last run |
|---|---|---|
| `npm run check` | `next typegen` and `tsc --noEmit`, ESLint with zero warnings allowed, then Vitest. | 394 tests in 14 files, all pass. |
| `npm test` | Vitest only. Convex functions run in `convex-test` with an in-memory database, so no server or account is needed. | Same 394 tests. |
| `npm run check:workflows` | Checks the three n8n exports for secrets, pinned data and the error-workflow link. | 3 files clean. |
| `npm run build` | Production build of the site. | Passes. |
| `npm run test:e2e` | Builds, starts the site, runs Chromium with Playwright and axe on the public page. | 8 tests, all pass. |

The 394 Vitest tests, by file: `loans` 81 (every state change, dates, overlap, permissions, activity), `http` 100 (signatures and each n8n endpoint), `deliveries` 59 (queue, retries, claims, reminders, stuck rows), `tools` 37, `contrast` 30 (both themes), `admin` 29, `signing` 11, `users` 11, `rateLimits` 9, `loanRules` 8, `auth` 6, `labels` 6, `audit` 4, `publicApi` 3. The 8 end-to-end tests are axe in light and dark at 360 and 1280 px (4), security headers and nonce (1), and the theme switch (3). `npm run test:e2e` prints a `fetch failed` line when Convex is not running: the public page catches it and shows a message. The same line appears in `npm run build`, which still succeeds.

`npm run check`, `check:workflows` and `build` run on every push and pull request in [.github/workflows/ci.yml](.github/workflows/ci.yml), with read-only permissions and no secrets. It copies `.env.example` to `.env.local` for the placeholder values.

## Known limits

- **What a manual pass covered.** The whole stack was run locally (Clerk development keys, local Convex, n8n, Mailpit) and every signed-in screen was used in Edge (Chromium) with one real Clerk account: add, edit and delete a tool, the board and its filter, request, approve, decline, cancel and mark returned with each email checked in Mailpit, Activity, all four Admin tabs (remove a listing, trusted lender, audit log), a failed email with Mailpit stopped and then **Retry**, the overdue reminder run by hand, the rate-limit messages, and a non-admin view of `/admin`. axe found no violations on any signed-in page, light and dark, at 360, 768, 640 and 1280 px. Eight bugs found this way were fixed, each in its own `Fix:` commit.
- **The second person was not a second browser.** Only one real Clerk account was used. The other side of each loan (requesting from or approving for that account) was played by seeded users through `npx convex run --identity`, which calls the same public functions with a made-up identity. A stranger calling another person's loan got `FORBIDDEN`. Signing out and in as a different Clerk user on the same browser was not tried; the cache reset for that case is covered by code review only.
- **Not checked by eye at narrow widths.** At 360, 768 and 640 px (used as a stand-in for 200% zoom) the pages were checked by axe and by measuring that nothing overflows, not by looking at screenshots. Real browser zoom, screen readers, Firefox and Safari were not tried. See [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md).
- In development Clerk's user button logs a React hydration warning, and the first signed-in page takes a few seconds while the account is set up. Production timing was not measured.
- The board still shows **Request** on a tool you already have a pending request for; the server refuses the duplicate with a clear message.
- An email can be sent twice if n8n sends it and stops before reporting. Email has no exactly-once delivery, so we chose a rare repeat over a lost message. "Sent" means the mail server accepted it: bounces are not tracked.
- Changing a signing secret has a short window where calls get `401` and are retried. See [docs/PRODUCTION.md](docs/PRODUCTION.md).
- Dates are UTC calendar days. A query left open past midnight UTC can show yesterday's availability until it next runs; every change checks again.
- A signed-out request to `/board` answers `200` with a redirect to `/sign-in` inside the streamed page, not a `302`. No data is in it.
- The local setup is for development: one n8n container, a local Convex deployment, a fake inbox. Only Chromium is tested.
- No account deletion, data retention schedule or load test yet.

## How AI was used

This project was built with Claude, under my direction, with the specs written before the code:

- **Claude Opus** drafted the [requirements](docs/RSD.md) and [specs](specs/README.md) from the brief and my decisions, and reviewed each step before it was committed.
- **Claude Sonnet** wrote the code and tests, one spec at a time.
- **Claude Opus** also ran the manual test pass described under Known limits, driving my browser, and wrote the fixes it found. I signed in to Clerk and pasted the keys myself.
- **Public skills** guided the work: Anthropic's `frontend-design`, Vercel's React and web design guidelines, and the official Convex, Clerk and n8n skills. They are kept locally and are not in this repository.

AI output can be wrong, so the permission rules and state changes have tests, and the limits above say what has not been checked.

## More

- [docs/RSD.md](docs/RSD.md): requirements and user stories
- [specs/](specs/README.md): the nine build specs
- [docs/DESIGN.md](docs/DESIGN.md): the shadow-board idea, colors and type
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md): what was checked, and what was not
- [docs/DEPLOY.md](docs/DEPLOY.md): Vercel, Convex and n8n deployment
- [docs/PRODUCTION.md](docs/PRODUCTION.md): what would change for production
- [n8n/README.md](n8n/README.md): the workflows and their setup
