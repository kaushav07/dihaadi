import { decodeIdToken, Google } from "arctic";
import { z } from "zod";
import type { OAuthProvider } from "./types";

const IdToken = z.object({
  sub: z.string(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

/** Google sign-in via OpenID Connect, with PKCE. */
export function googleProvider(clientId: string, clientSecret: string, redirectUri: string): OAuthProvider {
  const google = new Google(clientId, clientSecret, redirectUri);
  return {
    authorizationUrl: (state, codeVerifier) =>
      google.createAuthorizationURL(state, codeVerifier, ["openid", "profile"]),

    async profile(code, codeVerifier) {
      const tokens = await google.validateAuthorizationCode(code, codeVerifier);
      // The ID token came straight from Google's token endpoint over TLS, so its
      // signature need not be checked again (OpenID Connect Core 3.1.3.7).
      const claims = IdToken.parse(decodeIdToken(tokens.idToken()));
      return {
        provider: "google",
        providerUserId: claims.sub,
        name: claims.name ?? "Player",
        avatarUrl: claims.picture ?? null,
      };
    },
  };
}
