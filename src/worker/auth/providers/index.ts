import { githubProvider } from "./github";
import { googleProvider } from "./google";
import type { OAuthProvider, ProviderName } from "./types";

export * from "./types";

/** The real provider, or null when its client id or secret is not configured. */
export function oauthProviderFromEnv(name: ProviderName, env: Env, redirectUri: string): OAuthProvider | null {
  if (name === "github") {
    const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = env;
    return id && secret ? githubProvider(id, secret, redirectUri) : null;
  }
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env;
  return id && secret ? googleProvider(id, secret, redirectUri) : null;
}

export function providerConfigured(name: ProviderName, env: Env): boolean {
  return name === "github"
    ? Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
    : Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}
