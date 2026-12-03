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

In Supabase Auth, enable the email provider and **Confirm email**, and set the Site URL to the protected staging origin. The default confirmation and password reset emails use links. Open them in the same browser that requested them so KidyCode can complete the exchange. Existing templates that send a one-time code also work.

For the first technical test, use an address already on the Supabase project team. The built-in sender only delivers to team members and has a low quota. Configure a dedicated email sender before opening sign-up to external users.

### Enable Google for the pilot

1. In Google Auth Platform, create a Web application OAuth client for KidyCode. Copy the callback URL from the Google provider settings of the KidyCode Supabase project into the client's **Authorized redirect URIs**. Keep the Google app in Testing and add the intended pilot accounts to its test users.
2. In Supabase **Authentication → Sign In / Providers → Google**, add the OAuth client credentials and enable Google. Under **URL Configuration → Redirect URLs**, add the exact Worker callback, `https://kidycode-staging.annettemumbi1.workers.dev/api/adult-auth/google`. Keep the Site URL pointed at the Worker origin for the email flows.
3. Set the Worker's runtime variable `KIDYCODE_GOOGLE_AUTH=1`. **Continue with Google** becomes the default grown-up sign-in option. **Use email instead** opens the existing email sign-in and recovery flows.
4. With Cloudflare Access active, open `/guardian`, confirm you are an adult, and finish Google sign-in with a pilot account. Verify it returns to `/guardian`. For an existing grown-up account, use the same verified email and check its learner links and saved progress. Check that an adult without an institution role still cannot open an institution workspace.

## Check the private staging flow

1. In an Access-authorized browser, open `/guardian` or `/institution` while signed out of KidyCode. Check that it opens `/adult-login` and returns to that page after sign-in. A verified account needs a separate institution membership to see a workspace.
2. At `/adult-login`, create an adult account, open the confirmation email link in the same browser, and sign in with its password. With Google enabled, repeat using the pilot Google account.
3. In **Enrolling**, enrol two synthetic learners as a signed-in parent or guardian. Check that each has a distinct admission number and appears immediately in the account.
4. In a separate learner browser, use the private sign-in code at `/learner-login`. Confirm the age-appropriate course opens. Save a lesson, sign in again with the same code, and confirm progress remains.
5. Replace a learner’s sign-in code in the guardian dashboard and confirm the previous code and learner session stop working. Check that a different adult account cannot view their progress or replace the code.
6. Reset the adult password, confirm the new password works, and check that the two enrolled profiles remain available.

### Roll out enrolling on the existing private Worker

Run D1 migrations before activating a version that enables enrolling. The enrolment migration adds a table and leaves existing profiles and progress intact.

```bash
./node_modules/.bin/wrangler d1 migrations apply DB --config dist/server/wrangler.json --remote
./node_modules/.bin/wrangler versions upload --config dist/server/wrangler.json --keep-vars
./node_modules/.bin/wrangler versions deploy '<version ID>@100%' --config dist/server/wrangler.json
```

Use the ID printed by the upload. Version deployment preserves the existing Worker routes. Confirm the stable URL is still behind the Worker’s **All traffic** Access policy.
