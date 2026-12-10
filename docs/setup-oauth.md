# Setting up Google and GitHub sign-in

Dihaadi signs Players in with OAuth apps you create yourself. Both are free and need no credit card. You need two of each: one for local development and one for the deployed game, because each app's callback URL is fixed. (Google allows several callback URLs on one client, so one Google client can serve both if you prefer.)

Callback URLs:

| Where      | GitHub callback                                                    | Google redirect URI                                                |
| ---------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Local      | `http://localhost:5173/api/auth/github/callback`                   | `http://localhost:5173/api/auth/google/callback`                   |
| Production | `https://dihaadi.<subdomain>.workers.dev/api/auth/github/callback` | `https://dihaadi.<subdomain>.workers.dev/api/auth/google/callback` |

`<subdomain>` is your account's workers.dev subdomain, shown in the Cloudflare dashboard under **Workers & Pages**.

Until a provider is configured its sign-in button is greyed out; locally you can always use **Dev login** instead.

## GitHub

1. Sign in to GitHub and open **Settings → Developer settings → OAuth Apps → New OAuth App** (<https://github.com/settings/applications/new>).
2. Fill in:
   - **Application name**: `Dihaadi (local)` or `Dihaadi`
   - **Homepage URL**: `http://localhost:5173` or `https://dihaadi.<subdomain>.workers.dev`
   - **Authorization callback URL**: the GitHub callback from the table above
   - Leave **Enable Device Flow** unticked.
3. Click **Register application**. Copy the **Client ID**.
4. Click **Generate a new client secret** and copy it now; GitHub shows it only once.

Dihaadi asks only for the `read:user` scope (name, login and avatar). It does not read email or repositories.

## Google

1. Open the Google Cloud console (<https://console.cloud.google.com/>) with any Google account and create a project (e.g. `dihaadi`). No billing account is needed for sign-in.
2. Go to **Google Auth Platform → Branding** (older consoles: **APIs & Services → OAuth consent screen**) and click **Get started**:
   - App name `Dihaadi`, your support email.
   - Audience **External**.
   - Contact email, accept the policy, **Create**.
3. Under **Audience**, leave the app in **Testing** and add the Google accounts that may sign in as **Test users**. Publishing the app later lets anyone sign in; the `openid` and `profile` scopes Dihaadi uses do not need Google verification.
4. Go to **Clients → Create client**:
   - Application type **Web application**, name `Dihaadi`.
   - **Authorized redirect URIs**: add the Google redirect URI(s) from the table above.
5. Click **Create** and copy the **Client ID** and **Client secret**.

## Putting the values in

### Local

Copy `.dev.vars.example` to `.dev.vars` (git-ignored) and fill in:

```sh
GITHUB_CLIENT_ID="..."
GITHUB_CLIENT_SECRET="..."
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
```

Restart `npm run dev`, open <http://localhost:5173> and click **Sign in with GitHub** or **Sign in with Google**. Once signed in, the other provider's button reads **Link …** and adds it to the same Player.

### Production

Set each value as a Worker secret (you are prompted to sign in to Cloudflare the first time):

```sh
npx cf workers secrets update GITHUB_CLIENT_ID --worker dihaadi --text "..."
npx cf workers secrets update GITHUB_CLIENT_SECRET --worker dihaadi --text "..."
npx cf workers secrets update GOOGLE_CLIENT_ID --worker dihaadi --text "..."
npx cf workers secrets update GOOGLE_CLIENT_SECRET --worker dihaadi --text "..."
```

Never set `DEV_LOGIN` in production: it lets anyone sign in as any test Player. The production build does not even declare it.
