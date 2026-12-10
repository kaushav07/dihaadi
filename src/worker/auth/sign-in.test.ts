import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "../db/test-db";
import { type Profile, signIn } from "./sign-in";
import { type AuthStore, authStore } from "./store";

const github: Profile = { provider: "github", providerUserId: "42", name: "Asha", avatarUrl: null };
const google: Profile = { provider: "google", providerUserId: "g-7", name: "Asha G", avatarUrl: "https://x/a.png" };

let store: AuthStore;
let ids: number;
const opts = () => ({ now: new Date(0), newId: () => `p${++ids}` });

beforeEach(() => {
  store = authStore(createTestDb());
  ids = 0;
});

describe("signIn", () => {
  it("creates a Player on first sign-in and finds the same one after", async () => {
    expect(await signIn(store, github, null, opts())).toEqual({ ok: true, playerId: "p1", created: true });
    expect(await signIn(store, github, null, opts())).toEqual({ ok: true, playerId: "p1", created: false });
    expect(await store.getPlayer("p1")).toEqual({ id: "p1", name: "Asha", avatarUrl: null, providers: ["github"] });
  });

  it("gives different provider accounts different Players when signed out", async () => {
    await signIn(store, github, null, opts());
    expect(await signIn(store, google, null, opts())).toMatchObject({ playerId: "p2", created: true });
  });

  it("links a second provider to the signed-in Player", async () => {
    await signIn(store, github, null, opts());
    expect(await signIn(store, google, "p1", opts())).toEqual({ ok: true, playerId: "p1", created: false });
    expect((await store.getPlayer("p1"))?.providers).toEqual(["github", "google"]);
    // Signing in with either provider now reaches the same Player.
    expect(await signIn(store, google, null, opts())).toMatchObject({ playerId: "p1" });
  });

  it("refuses to link an account that belongs to another Player", async () => {
    await signIn(store, github, null, opts());
    await signIn(store, google, null, opts());
    expect(await signIn(store, google, "p1", opts())).toEqual({ ok: false, error: "account_in_use" });
  });

  it("refuses a second account at a provider the Player already linked", async () => {
    await signIn(store, github, null, opts());
    const other = { ...github, providerUserId: "99" };
    expect(await signIn(store, other, "p1", opts())).toEqual({ ok: false, error: "provider_already_linked" });
  });

  it("treats a session for a deleted Player as signed out", async () => {
    expect(await signIn(store, github, "gone", opts())).toMatchObject({ ok: true, created: true });
  });
});

describe("authStore sessions", () => {
  it("stores, extends and deletes sessions by hash", async () => {
    await signIn(store, github, null, opts());
    await store.createSession("hash", "p1", new Date(1000), new Date(0));
    expect(await store.getSession("hash")).toEqual({ playerId: "p1", expiresAt: new Date(1000) });
    await store.extendSession("hash", new Date(2000));
    expect(await store.getSession("hash")).toEqual({ playerId: "p1", expiresAt: new Date(2000) });
    await store.deleteSession("hash");
    expect(await store.getSession("hash")).toBeNull();
  });
});
