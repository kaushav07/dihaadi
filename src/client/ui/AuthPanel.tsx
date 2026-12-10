import { useEffect, useState } from "preact/hooks";
import { apiFetch } from "../api";

type Provider = "github" | "google";
type Player = { id: string; name: string; avatarUrl: string | null; providers: string[] };
type AuthConfig = { providers: Record<Provider, boolean>; devLogin: boolean };

const LABELS: Record<Provider, string> = { google: "Google", github: "GitHub" };
const ERRORS: Record<string, string> = {
  invalid_state: "Sign-in expired, please try again.",
  provider_failed: "The provider could not sign you in.",
  account_in_use: "That account already belongs to another Player.",
  provider_already_linked: "You already linked an account there.",
};

/** Sign in, link a second provider, sign out. */
export function AuthPanel({ onPlayerChange }: { onPlayerChange?: (playerId: string | null) => void }) {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [player, setPlayer] = useState<Player | null | undefined>(undefined);
  const [error] = useState(() => new URLSearchParams(location.search).get("auth_error"));

  async function refresh() {
    const res = await apiFetch("/api/auth/me");
    setPlayer(res.ok ? ((await res.json()) as Player) : null);
  }

  useEffect(() => {
    apiFetch("/api/auth/config")
      .then((r) => r.json() as Promise<AuthConfig>)
      .then(setConfig)
      .catch(() => setConfig(null));
    refresh().catch(() => setPlayer(null));
    if (error) history.replaceState(null, "", location.pathname);
  }, [error]);

  async function devLogin() {
    await apiFetch("/api/auth/dev-login", { method: "POST" });
    await refresh();
  }

  async function signOut() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setPlayer(null);
  }

  useEffect(() => {
    if (player !== undefined) onPlayerChange?.(player?.id ?? null);
  }, [player, onPlayerChange]);

  if (player === undefined) return null;
  const providers = (Object.keys(LABELS) as Provider[]).filter((p) => !player?.providers.includes(p));

  return (
    <div class="auth-panel">
      {error && <p role="alert">{ERRORS[error] ?? "Sign-in failed."}</p>}
      {player && (
        <p>
          Signed in as <strong>{player.name}</strong>{" "}
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </p>
      )}
      {providers.map((p) => (
        <a
          key={p}
          class="auth-button"
          href={`/api/auth/${p}`}
          aria-disabled={config?.providers[p] === false}
          title={config?.providers[p] === false ? "Not configured on this server" : undefined}
        >
          {player ? `Link ${LABELS[p]}` : `Sign in with ${LABELS[p]}`}
        </a>
      ))}
      {!player && config?.devLogin && (
        <button type="button" onClick={devLogin}>
          Dev login
        </button>
      )}
    </div>
  );
}
