import { CodeChallengeMethod, OAuth2Client } from "arctic";
import { z } from "zod";
import type { OAuthProvider } from "./types";

const AUTHORIZE = "https://github.com/login/oauth/authorize";
const TOKEN = "https://github.com/login/oauth/access_token";

const GitHubUser = z.object({
  id: z.number(),
  login: z.string(),
  name: z.string().nullable(),
  avatar_url: z.string().nullable(),
});

/**
 * GitHub OAuth App sign-in. Uses arctic's generic client because its GitHub
 * helper has no PKCE, which GitHub supports.
 */
export function githubProvider(clientId: string, clientSecret: string, redirectUri: string): OAuthProvider {
  const client = new OAuth2Client(clientId, clientSecret, redirectUri);
  return {
    authorizationUrl: (state, codeVerifier) =>
      client.createAuthorizationURLWithPKCE(AUTHORIZE, state, CodeChallengeMethod.S256, codeVerifier, ["read:user"]),

    async profile(code, codeVerifier) {
      const tokens = await client.validateAuthorizationCode(TOKEN, code, codeVerifier);
      const res = await fetch("https://api.github.com/user", {
        headers: {
          Authorization: `Bearer ${tokens.accessToken()}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "dihaadi",
        },
      });
      if (!res.ok) throw new Error(`GitHub user lookup failed: ${res.status}`);
      const user = GitHubUser.parse(await res.json());
      return {
        provider: "github",
        providerUserId: String(user.id),
        name: user.name || user.login,
        avatarUrl: user.avatar_url,
      };
    },
  };
}
