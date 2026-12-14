# Deploying LendLoop

Three parts: **Vercel** runs the website, **Convex** runs the data and backend, **n8n** sends the messages. Each one gets only the secrets it needs.

## 1. Vercel

Import the repository. Leave the framework (Next.js), root directory and build command alone: `vercel.json` sets the build to `npx convex deploy --cmd 'npm run build'`, which publishes the Convex functions and then builds the site.

| Name | Value | Environment | Secret |
|---|---|---|---|
| `CONVEX_DEPLOY_KEY` | Convex dashboard → the project's **Production** deployment → Settings → General → Generate Production Deploy Key | Production only | Yes |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk → API keys, starts with `pk_test_` | Production | No |
| `CLERK_SECRET_KEY` | Clerk → API keys, starts with `sk_test_` | Production | Yes |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` | Production | No |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-in` | Production | No |

Do **not** add:
- `NEXT_PUBLIC_CONVEX_URL`: the build command fills it in. A copied local value (`http://127.0.0.1:3210`) would break the site.
- `CONVEX_DEPLOYMENT`: local development only.
- The n8n secrets: the website never uses them.

## 2. Convex

Set these on the **Production** deployment: dashboard → Settings → Environment Variables.

| Name | Value | Secret |
|---|---|---|
| `CLERK_FRONTEND_API_URL` | Clerk's Frontend API URL, `https://….clerk.accounts.dev`. **Set it before the first Vercel build**, which fails without it. | No |
| `N8N_WEBHOOK_URL` | `https://<your n8n address>/webhook/loan-events` | No |
| `CONVEX_TO_N8N_SECRET` | 64 random characters | Yes |
| `N8N_TO_CONVEX_SECRET` | 64 **different** random characters | Yes |

Make each secret with:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use new values here, not the ones from local development.

## 3. n8n

Convex in the cloud cannot reach an n8n running on a laptop, so n8n needs a public HTTPS address: n8n Cloud, or self-hosted behind HTTPS. Import the three workflows, create the credentials from spec 006 with the same two secrets, and set the Convex address to `https://<deployment>.convex.site` (`.site`, not `.cloud`).

Without it, the site still works, but messages fail. The failures are visible on the admin page.

## 4. After the first deploy

1. Open the site and sign in once, so your user exists.
2. Make yourself an admin: `npx convex run --prod users:setRole '{"email":"you@example.com","role":"admin"}'`
3. Check the public page in a private window, then list, request, approve and return a tool with two accounts.

## Good to know

- **Clerk keys.** Clerk's production keys need a domain you own and do not work on `*.vercel.app`. For a demo, use the development keys: they allow 100 users and show a development notice. With your own domain, switch to `pk_live_` and `sk_live_` keys and update `CLERK_FRONTEND_API_URL`.
- **Preview deployments.** Give `CONVEX_DEPLOY_KEY` the Production environment only. Otherwise every branch would publish over the live backend. To use previews, add a separate Convex **Preview** key for that environment.
- **Changed a variable?** Redeploy. `NEXT_PUBLIC_` values are fixed at build time.
- **Vercel's free plan** is for non-commercial use.
