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

export type Auth = {
  /** undefined while loading, null when signed out. */
  player: Player | null | undefined;
  config: AuthConfig | null;
  error: string | null;
  devLogin: () => Promise<void>;
  signOut: () => Promise<void>;
};

/** Who is signed in, and the actions that change it. */
export function useAuth(): Auth {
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

  return {
    player,
    config,
    error,
    async devLogin() {
      await apiFetch("/api/auth/dev-login", { method: "POST" });
      await refresh();
    },
    async signOut() {
      await apiFetch("/api/auth/logout", { method: "POST" });
      setPlayer(null);
    },
  };
}

function ProviderLinks({ auth }: { auth: Auth }) {
  const providers = (Object.keys(LABELS) as Provider[]).filter((p) => !auth.player?.providers.includes(p));
  return (
    <>
      {providers.map((p) => (
        <a
          key={p}
          class="auth-button"
          href={`/api/auth/${p}`}
          aria-disabled={auth.config?.providers[p] === false}
          title={auth.config?.providers[p] === false ? "Not configured on this server" : undefined}
        >
          {auth.player ? `Link ${LABELS[p]}` : `Sign in with ${LABELS[p]}`}
        </a>
      ))}
    </>
  );
}

/** The title screen while signed out. */
export function SignInSplash({ auth }: { auth: Auth }) {
  return (
    <div class="splash">
      <div class="splash-card">
        <h1 class="logo">Dihaadi</h1>
        <p class="logo-tag">Naukri, chai, metro. Ek game life in Delhi NCR.</p>
        {auth.error && (
          <p class="auth-error" role="alert">
            {ERRORS[auth.error] ?? "Sign-in failed."}
          </p>
        )}
        <ProviderLinks auth={auth} />
        {auth.config?.devLogin && (
          <button type="button" class="btn-gold" onClick={() => void auth.devLogin()}>
            Dev login
          </button>
        )}
      </div>
    </div>
  );
}

/** Account settings for a signed-in Player: link another provider, sign out. */
export function AccountActions({ auth }: { auth: Auth }) {
  if (!auth.player) return null;
  return (
    <div class="profile-section">
      <p>
        Signed in as <strong>{auth.player.name}</strong>
      </p>
      <ProviderLinks auth={auth} />
      <button type="button" onClick={() => void auth.signOut()}>
        Sign out
      </button>
    </div>
  );
}
