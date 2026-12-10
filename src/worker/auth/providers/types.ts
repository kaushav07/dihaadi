import type { Profile } from "../sign-in";

export type ProviderName = "github" | "google";
export const PROVIDERS: readonly ProviderName[] = ["github", "google"];

/** One OAuth sign-in provider; faked in tests. */
export interface OAuthProvider {
  /** Where to send the browser; uses PKCE (S256) with `codeVerifier`. */
  authorizationUrl(state: string, codeVerifier: string): URL;
  /** Exchanges the callback `code` and returns who signed in. */
  profile(code: string, codeVerifier: string): Promise<Profile>;
}
