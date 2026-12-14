# LendLoop: Requirements Specification Document (RSD)

**Product:** LendLoop, a neighborhood tool-lending board
**Tagline:** Borrow what you need. Lend what you don't.
**Status:** Approved for build
**Source:** Fluence full-stack take-home brief

## 1. Purpose

Neighbors list tools they are willing to lend, ask to borrow from each other, and get automatic notifications and reminders. The app has to be small, easy to use, and careful with personal data.

## 2. Goals and non-goals

**Goals**
- G1. Anyone can see what is available to borrow without learning who owns it.
- G2. A signed-in neighbor can list a tool, request one, and follow a loan to its return.
- G3. Every permission is enforced on the server, inside Convex functions.
- G4. Automations are signed in both directions, safe to retry, and never fail silently.

**Non-goals:** payments, deposits, chat, maps, photos, native apps, multi-neighborhood tenancy.

## 3. Roles

| Role | Can do |
|---|---|
| Visitor (signed out) | See the name and category of available tools. Sign in. |
| User | List tools; edit and delete their own; request others' tools; approve or decline requests on their own tools; cancel their own pending requests; mark a loan of their own tool as returned. |
| Admin | Everything a user can do, plus: remove any listing, view all loans, mark a lender as trusted, see automation failures. |

Admins do **not** approve, decline or return other people's loans.

## 4. Stack

Next.js (App Router), TypeScript, Clerk (authentication), Convex (data and backend logic), n8n (automation, self-hosted with Docker), Tailwind CSS.

## 5. User stories

Priority: **M** must, **S** should, **B** bonus.

### Public
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-01 | As a visitor, I want to see which tools are available, so I can decide whether to join. | The home page shows the LendLoop name, the tagline and the available tools. Each shows **name and category only**. The server response contains no ids, owner or description. Tools on loan or removed are absent. | M |
| US-02 | As a visitor, I want one clear way in. | A "Sign in to lend or borrow" button opens Clerk. Signed-in people see a link to the board instead. | M |

### Account
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-03 | As a new member, I want to start right after signing in. | The first sign-in creates one user record with the role `user`. Signing in again never creates a second one or changes the role. | M |
| US-04 | As the operator, I want to make someone an admin safely. | The role can be changed only by an internal function run from the Convex CLI. No public function accepts a role. | M |

### Lending
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-05 | As a lender, I want to list a tool. | Name, category, condition and short description are required and validated on the server. The owner is taken from the session, never from the request. | M |
| US-06 | As a lender, I want to edit or delete my own listing. | Only the owner can. Deleting is refused while a loan is approved and not returned. Deleting cancels pending requests. | M |
| US-07 | As a lender, I want to see my listings. | "My listings" shows my tools and their availability. | M |
| US-08 | As a lender, I want to approve or decline requests for my tools. | "Incoming requests" lists them. Only the tool's owner can decide, and only while the request is pending. Approval is refused if the dates overlap another approved loan. | M |
| US-09 | As a lender, I want to mark a loan as returned. | Only the tool's owner, and only for an approved loan. The tool is then available again. | M |

### Borrowing
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-10 | As a borrower, I want to browse and filter tools. | All tools are shown with availability and can be filtered by category. A trusted lender has a badge. | M |
| US-11 | As a borrower, I want to request a tool for a date range. | Start is today or later, end is on or after start, 30 days at most. I cannot request my own tool, have two pending requests for one tool, or request dates that overlap an approved loan. | M |
| US-12 | As a borrower, I want to follow my requests. | "My requests" shows each request, its status and whether it is overdue. I can cancel a pending one. | M |

### Administration
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-13 | As an admin, I want to remove any listing. | The listing disappears for everyone and its pending requests are cancelled. Loan history is kept. | M |
| US-14 | As an admin, I want to see all loans. | A paginated list with tool, lender, borrower, dates and status. | M |
| US-15 | As an admin, I want to mark a lender as trusted. | Can be switched on and off. The badge shows on that lender's tools. | M |

### Automation
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-16 | As a lender or borrower, I want to be told when a request is created or changes. | Convex calls an n8n webhook. The person who did not make the change is notified: the lender when a request is created or cancelled by the borrower; the borrower when it is approved, declined, returned, or cancelled because the listing was removed. | M |
| US-17 | As a borrower, I want a reminder when a loan is overdue. | A daily n8n workflow fetches overdue loans from Convex, sends one reminder per loan per day, and writes the result back. | M |
| US-18 | As the operator, I want forged or replayed calls rejected. | Both directions use HMAC-SHA256 with a separate secret each. Bad or missing signatures and timestamps older than 5 minutes are refused. | M |
| US-19 | As the operator, I want retries to be harmless. | Repeating any call creates no second record, notification or reminder. | M |
| US-20 | As the operator, I want to see failures. | Calls are retried with backoff. What still fails goes through an n8n error workflow, shows on the admin page, and can be retried there. | M |
| US-21 | As a lender or borrower, I want to see what the automation did. | Each loan shows recent activity, such as "Reminder sent 2 days ago". Only the two people on the loan and admins can see it. | B |

### Protection and speed
| ID | Story | Acceptance criteria | P |
|---|---|---|---|
| US-22 | As a member, I want protection from spam and abuse. | Every write is limited per person. Going over says when to try again. Loan requests, which send email, are limited most. | M |
| US-23 | As the operator, I want a record of admin actions. | Role changes, removed listings, trust changes and retries are logged with who, what and when. The log cannot be edited. | S |
| US-24 | As anyone, I want the app to feel fast. | Moving between pages shows data already loaded. The public page does not query the database for every visitor. | S |
| US-25 | As someone who uses a keyboard, a screen reader or zoom, I want to do everything the app offers. | Every screen meets WCAG 2.2 AA and passes spec 009. | M |
| US-26 | As anyone, I want light or dark colors. | Follows the device by default, can be switched, is remembered, and never flashes the wrong theme. | S |

## 6. Business rules

- BR-1. Dates are calendar days (`YYYY-MM-DD`) in **UTC**. "Today" is always worked out on the server.
- BR-2. Loan states: `pending` → `approved` | `declined` | `cancelled`; `approved` → `returned`. No other change is possible.
- BR-3. A loan is **overdue** when it is `approved` and its end date is before today. This is worked out, not stored.
- BR-4. A tool is **on loan** when it has an `approved` loan that has started. An overdue tool stays on loan until it is returned.
- BR-5. An approved loan that is overdue blocks every new approval for that tool.
- BR-6. One reminder per loan per UTC day.

## 7. Non-functional requirements

- NFR-1 **Security.** Deny by default. Every Convex function that is not public starts with an identity check, and loads the record before checking ownership. Secrets live only in environment variables and n8n credentials.
- NFR-2 **Data minimization.** Each response and webhook carries only the fields its reader needs. Emails are never sent to another user's browser. Logs and failure records hold no emails, names or message text.
- NFR-3 **Accessibility.** WCAG 2.2 AA: labels, keyboard use, visible focus, contrast, status not shown by color alone.
- NFR-4 **Performance.** Queries use indexes. Lists that can grow are paginated or capped.
- NFR-5 **Quality.** Strict TypeScript, no `any`. Every permission rule and state change has a test, including the refused cases.

## 8. Brief-to-story traceability

| Brief requirement | Stories | Spec |
|---|---|---|
| Public page, tagline, read-only list, sign-in button | US-01, US-02 | 002 |
| List a tool; all tools with availability and filter; My listings | US-05, US-06, US-07, US-10 | 002 |
| Request dates; approve or decline; returned; My and Incoming requests | US-08, US-09, US-11, US-12 | 003 |
| Admin and user roles, enforced in Convex | US-03, US-04, US-13 to US-15 | 001, 004 |
| Request notification workflow | US-16 | 005, 006 |
| Overdue reminder workflow | US-17 | 005, 006 |
| Signed both ways, secrets, idempotent, retries and error workflow | US-18 to US-20 | 005, 006 |
| Bonus: automation activity on each loan | US-21 | 007 |
| Security-minded thinking (evaluation) | US-22, US-23 | 008 |
| UX and practicality (evaluation) | US-24 to US-26 | 008, 009 |
| README, exported workflows, production note | - | 006, 007 |
