import type { Provider } from "../db/schema";
import type { AuthStore } from "./store";

/** Who a provider says the person is. */
export type Profile = {
  provider: Provider;
  providerUserId: string;
  name: string;
  avatarUrl: string | null;
};

export type SignInResult =
  | { ok: true; playerId: string; created: boolean }
  /** The provider account already belongs to another Player. */
  | { ok: false; error: "account_in_use" }
  /** The signed-in Player already linked a different account at this provider. */
  | { ok: false; error: "provider_already_linked" };

/**
 * Finds or creates the Player for a provider account. One account is one
 * Player; a signed-in Player who signs in with a new provider links it instead.
 */
export async function signIn(
  store: AuthStore,
  profile: Profile,
  currentPlayerId: string | null,
  opts: { now: Date; newId: () => string },
): Promise<SignInResult> {
  const owner = await store.playerIdForAccount(profile.provider, profile.providerUserId);
  const current = currentPlayerId ? await store.getPlayer(currentPlayerId) : null;

  if (current) {
    if (owner === current.id) return { ok: true, playerId: current.id, created: false };
    if (owner) return { ok: false, error: "account_in_use" };
    if (current.providers.includes(profile.provider)) return { ok: false, error: "provider_already_linked" };
    await store.linkAccount(current.id, profile.provider, profile.providerUserId, opts.now);
    return { ok: true, playerId: current.id, created: false };
  }

  if (owner) return { ok: true, playerId: owner, created: false };

  const playerId = opts.newId();
  await store.createPlayer({ id: playerId, name: profile.name, avatarUrl: profile.avatarUrl }, opts.now);
  await store.linkAccount(playerId, profile.provider, profile.providerUserId, opts.now);
  return { ok: true, playerId, created: true };
}
