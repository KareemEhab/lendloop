# n8n for LendLoop

Three workflows send the emails. n8n and Mailpit (a fake inbox) run in Docker, bound to `127.0.0.1`.

| File | Name in n8n | What it does |
|---|---|---|
| `workflows/1-request-notification.json` | LendLoop: request notification | Webhook `POST /webhook/loan-events`. Checks the signature, answers 202, claims the event, sends the email, reports the result. |
| `workflows/2-overdue-reminders.json` | LendLoop: overdue reminders | Daily at 08:00 UTC (and a manual trigger). Fetches overdue loans, then claims, sends and reports one reminder per loan. |
| `workflows/3-error-workflow.json` | LendLoop: error workflow | Reports workflow name, execution id and the code `WORKFLOW_ERROR` to Convex. Never reads the error message. |

## Set up locally

1. `cp n8n/.env.example n8n/.env`, then fill it in with random values (the command is in that file). `n8n/.env` is ignored by git.
2. Give Convex the same secrets and the webhook address:
   ```
   npx convex env set CONVEX_TO_N8N_SECRET <value from n8n/.env>
   npx convex env set N8N_TO_CONVEX_SECRET <value from n8n/.env>
   npx convex env set N8N_WEBHOOK_URL http://localhost:5678/webhook/loan-events
   ```
3. `docker compose -f n8n/docker-compose.yml up -d`
4. Open http://localhost:5678 and create the owner account (any local-only email and password). You need it only to open the editor: `npm run n8n:setup` in the next step works without it.
5. `npm run n8n:setup` creates the three credentials (the secrets go straight from `n8n/.env` into n8n's encrypted store), imports the three workflows, publishes them and restarts n8n.
6. Start Convex (`npx convex dev`). Emails appear at http://localhost:8025.

The Convex HTTP actions are at `http://127.0.0.1:3211`. From inside Docker that is `http://host.docker.internal:3211`, which is what the **Settings** node of each workflow contains.

## Doing it by hand instead of `npm run n8n:setup`

Create three credentials, with exactly these names (workflows refer to them by name and id):

| Name | Type | Value |
|---|---|---|
| `LendLoop: verify Convex` | Crypto | Hmac Secret = `CONVEX_TO_N8N_SECRET` |
| `LendLoop: sign to Convex` | Crypto | Hmac Secret = `N8N_TO_CONVEX_SECRET` |
| `LendLoop: mail` | SMTP | host `mailpit`, port `1025`, no user, SSL off, "Disable STARTTLS" on |

Import the files (3 first), publish 1 and 2. The workflow files hold credential ids and names only, never values. If your credentials get other ids, open each workflow and pick them in the nodes that show a warning.

## The error workflow link

Workflows 1 and 2 have **Settings > Error workflow** set to `LendLoop: error workflow` (id `LLerror000000001`). The export keeps that setting and the files keep their ids, so importing keeps the link. If you recreate the error workflow under another id, set it again in both workflows: open the workflow, the three dots menu, Settings, Error workflow, Save. Error workflows run only for production runs (published workflows), not for a test run in the editor. `npm run check:workflows` fails if the link is missing.

## Deploying (cloud n8n)

- Change the **Settings** node in each of the three workflows: the Convex address becomes `https://<deployment>.convex.site` (`.site`, not `.cloud`), and the sender address your SMTP provider allows.
- Replace the `LendLoop: mail` credential with your real SMTP account, keeping its name.
- Use the production secrets in both Crypto credentials and in Convex. Set `N8N_WEBHOOK_URL` in Convex to the public production URL of the webhook.

## Design notes

- **Secrets.** `$env` is blocked in n8n 2.x nodes and stays blocked. The secrets live only in Crypto credentials.
- **Signature.** Both directions sign `{timestamp}.{path}.{raw body}` with HMAC-SHA256 (spec 005). The webhook keeps the raw body (Webhook option "Raw Body"), reads it as text, and signs it with the Crypto node. The two signatures are compared by taking another HMAC of each, so the comparison does not depend on where they first differ. Outgoing calls are built, signed and sent as three nodes, so the signed text is exactly the text sent.
- **No duplicates.** Convex's claim endpoints let one run win. A repeated event gets `claimed: false` and stops.
- **Failures.** Every HTTP and email node tries 3 times. A failed send is reported as `SEND_FAILED`, an unknown address as `NO_EMAIL`, and anything that still breaks goes to the error workflow, which writes a row Convex shows under Admin > Automation, where a failed message can be retried.
- **Data kept.** Successful runs are not saved (they contain an email address). Failed runs are kept 7 days (`docker-compose.yml`, and `saveDataSuccessExecution: none` in each workflow).
- **Limit.** If n8n sends an email and then stops before reporting it, the message can be sent again after the 10-minute claim expires. Email has no exactly-once delivery.

## Changing the workflows

Edit them in the n8n editor, then run `npm run n8n:export` (it writes `n8n/workflows/*.json` without owner details or counters) and `npm run check:workflows`.
