# What would change for production

LendLoop runs locally and can be deployed for a demo ([DEPLOY.md](DEPLOY.md)). This page says what a real launch would need, in the order I would do it. Each item names the part of this code it touches.

## Before launch

**1. Hosting and environments.** Keep Vercel for the site and a Convex **Production** deployment, with a separate Convex dev deployment and a Vercel preview setup (DEPLOY.md explains why the deploy key is Production only). Keep one n8n per environment: staging and production must not share secrets, credentials or a mail account.

**2. Clerk production instance on a domain we own.** Production keys (`pk_live_`, `sk_live_`) do not work on `*.vercel.app`. Create the production instance, set its Frontend API URL as `CLERK_FRONTEND_API_URL` in Convex, add the `email` and `name` session claims again (they are per instance), and re-check the Content-Security-Policy in `src/proxy.ts`, which allows only this site, Clerk and the Convex deployment. Turn on Clerk's bot and brute-force protection: Convex cannot see a trustworthy IP, so this is where sign-up abuse is stopped (spec 008).

**3. A real email provider.** Mailpit accepts everything. Replace the `LendLoop: mail` SMTP credential and the sender address in each workflow's Settings node with a transactional provider, on a domain with **SPF, DKIM and DMARC** set up (start DMARC at `p=none`, read the reports, then tighten). Today "sent" means the SMTP server accepted the message. Bounces and complaints are not read back, so add the provider's webhook or polling and stop sending to addresses that bounce. Without this, mail from a new domain will land in spam.

**4. n8n that can be trusted.** The local container is one process with SQLite in a Docker volume. For production, run n8n behind HTTPS with its editor not open to the internet (VPN, IP allowlist or SSO), and use **queue mode**: Postgres for data, Redis for the queue, separate workers, so a restart or a slow SMTP call does not drop a run. Keep the 10-minute claim lease in `convex/lib/deliveries.ts` longer than the slowest send. Back up `N8N_ENCRYPTION_KEY` somewhere other than the server: without it, saved credentials are unreadable. Keep pruning on (`docker-compose.yml`: failed runs 7 days, successful runs not saved, because they hold an email address).

**5. Secrets and rotation without a gap.** Use new 64-character secrets for production, kept in Vercel, Convex and n8n credentials only. **Rotation is not smooth today.** `convex/http.ts` checks one `N8N_TO_CONVEX_SECRET`, and each workflow checks one `CONVEX_TO_N8N_SECRET`, so changing a value makes in-flight calls fail with `401` until the other side catches up. Failed sends are retried (10 s, 1, 5, 30 min), which covers a short window, but the right fix is two valid secrets at once:
   - Convex reads `…_SECRET` and `…_SECRET_PREVIOUS` and accepts a signature from either, in `verifySignature` (`convex/lib/signing.ts`).
   - Each n8n workflow verifies against two Crypto credentials, current and previous.
   - Procedure: add the new secret as current and keep the old as previous on the **receiving** side; switch the **sending** side to the new one; remove the old one after a day.

**6. Monitoring and alerts on failed deliveries.** Today a failure is visible only if an admin opens **Admin → Automation**. Add a push: a Convex cron that counts `failed` deliveries and workflow failures in the last hour and calls a signed n8n webhook (or a chat or email alert) when the count is above zero, plus an alert if nothing was `sent` for a day while loans changed. Also watch n8n's `/healthz`, set the n8n error workflow to alert a person as well as write to Convex, and send Convex logs (log streaming) and Vercel logs to one place. Log lines already hold no emails or names.

**7. Backups and a restore test.** Turn on Convex backups for the production deployment and export before risky changes (`npx convex export --prod`). Back up n8n's database. Workflows are already in git (`npm run n8n:export`), credentials are not. Do a restore into a scratch deployment once before launch and write down how long it takes. A backup that was never restored is a guess.

**8. Data retention and account deletion.** There is no way to delete an account yet. Before launch:
   - A Clerk `user.deleted` webhook (or a button) runs an internal Convex function: cancel the person's pending requests, delete their tools, and replace `name` and `email` on the `users` row with neutral values, keeping the row so old loans and audit rows still point at something. Loan history keeps the tool name and dates only.
   - A cron deletes `sent` and `failed` rows older than a set period (for example 90 days) from `deliveries` and `automationFailures`, and a policy decides how long `auditLog` is kept.
   - A short privacy notice that says what is stored (name, email, loans, dates) and why.

**9. A firewall and network rate limits.** Convex limits are per signed-in user, so they do nothing against anonymous floods. Put Vercel's firewall (or a CDN such as Cloudflare) in front of the site with rate rules on `/` and `/sign-in`. For the five `/n8n/*` endpoints on the Convex site URL, allow only n8n's egress IP at the edge if you can get a fixed one. A bad signature is already cheap to reject (no database write), so this is defence in depth. Keep n8n's webhook path rate limited and its editor private.

**10. CI that gates deploys.** `.github/workflows/ci.yml` runs `npm run check`, `check:workflows` and `build`. Make it a required check on `main` with branch protection, so Vercel production deploys only from a green `main`.

## Soon after launch

- **Playwright in CI.** Add `npm run test:e2e` (install Chromium in the job). Add a signed-in test that uses a Clerk test instance with a dedicated test account, so the signed-in screens, including loan **Activity**, are finally covered by axe and a keyboard run.
- **Dependency and secret scanning.** Dependabot or Renovate, `npm audit` in CI, GitHub secret scanning, and pin third-party actions by commit SHA instead of major version.
- **Load test.** Aim at the paths that could hurt: the public page (the 30-second cache should hold Convex to about two queries a minute), paginated lists with many loans, and many n8n runs claiming at once. Check that `loans/overdue` (100 loans per call, `truncated`) is still enough: if not, loop in the workflow.
- **Penetration test or a structured review** of the authorization rules (every loan and tool id should return `FORBIDDEN` or `NOT_FOUND` to a stranger), the two HMAC schemes, and the CSP. The tests in `convex/` cover the rules; a person should still try to break them.
- **Operations notes:** who is on call, what to do when n8n is down (Convex keeps retrying for about 36 minutes, then rows show as failed and an admin can retry them).

## Can wait

- **An SMS or email preference.** Add `notifyBy: "email" | "sms"` to `users`, a settings screen, and a branch in the n8n notification workflow. SMS needs a provider, phone numbers (more personal data, so consent and retention rules), and costs money per message, so keep email as the default and decide only once people ask for it.
- **Reminders on a schedule per person** (time zone, quiet hours). Dates are UTC days today, which is fine for one neighborhood.
- **Several neighborhoods, photos, chat, payments.** Non-goals in the RSD.
- **Exactly-once email.** Not possible with SMTP. A rare repeat is the accepted trade for never losing a message.
