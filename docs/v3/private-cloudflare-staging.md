# KidyCode private Cloudflare staging

Start with a dedicated Cloudflare Workers Free deployment and an empty D1 database. The Worker exposes no public route on its first deployment. Supabase Auth stores adult accounts. D1 stores learner profiles, guardian links and learning progress.

## Build and deploy

Use Node 24 and authenticate Wrangler in the Cloudflare account that will own staging. Reuse a dedicated staging database if one already exists. Otherwise, run `npx wrangler d1 create kidycode-staging` and take its database ID from the result.

```bash
npm ci
export KIDYCODE_STAGING_D1_ID='<staging D1 database ID>'
KIDYCODE_WORKERS_DEPLOY=1 npm run build:staging
npx wrangler d1 migrations apply DB --config dist/server/wrangler.json --remote
npx wrangler deploy
```

In **Workers & Pages → kidycode-staging → Access**, protect **All traffic** and allow only the intended test adults. Then enable the `workers.dev` route in **Settings → Domains & Routes**. Verify in a signed-out browser that Cloudflare Access guards both the home page and the API. Keep preview URLs disabled. The build disables the `workers.dev` route, so after future deploys verify that Access still applies before re-enabling it.

## Connect adult accounts

Add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` to the Worker runtime variables using the dedicated KidyCode Supabase project. The staging build sets `KIDYCODE_AUTH_MODE=supabase`.

In Supabase Auth, enable the email provider and **Confirm email**, and set the Site URL to the protected staging origin. Use these email templates.

| Template | Subject | HTML body |
| --- | --- | --- |
| Confirm sign up | Verify your KidyCode email | `<p>Your KidyCode verification code is <strong>{{ .Token }}</strong>.</p><p>Enter it on KidyCode to verify your email. If you did not request a code, you can ignore this email.</p>` |
| Reset password | Your KidyCode password reset code | `<p>Your KidyCode password reset code is <strong>{{ .Token }}</strong>.</p><p>Enter it on KidyCode to choose a new password. If you did not request a code, you can ignore this email.</p>` |

For the first technical test, use an address already on the Supabase project team. The built-in sender only delivers to team members and has a low quota. Configure a dedicated email sender before opening sign-up to external users.

## Check the private staging flow

1. At `/adult-login`, create an adult account, enter the emailed code, then sign out and back in with its password.
2. Create two synthetic learner profiles and link each from the grown-up dashboard using its learner connection code.
3. Save a lesson, sign in from a second browser or device, and verify both learners and the saved progress. Open the saved lesson on the new device using a learner transfer code.
4. Reset the adult password, confirm the new password works, and check that the two connected profiles remain available.
