import { describe, expect, it, vi } from "vitest";
import type { MetroState } from "../../shared/metro-trip";
import { gateMedia, gateState } from "./gate";

const empty: MetroState = { card: null, token: null, qr: null, inside: null };
const withToken: MetroState = { ...empty, token: { stationId: "rajiv-chowk", fare: 30, boughtAt: 1 } };

describe("gateMedia", () => {
  it("takes this station's token at a DMRC gate, else a card", () => {
    expect(gateMedia(withToken, "dmrc", "rajiv-chowk")).toBe("token");
    expect(gateMedia(withToken, "dmrc", "kashmere-gate")).toBeNull();
    expect(gateMedia({ ...empty, card: { balance: 50, deposit: 50 } }, "dmrc", "x")).toBe("card");
  });

  it("takes a QR from here at an RRTS gate, never a token", () => {
    const qr = { from: "sarai", to: "meerut", fare: 90, premium: false, boughtAt: 1 };
    expect(gateMedia({ ...withToken, qr }, "rrts", "sarai")).toBe("qr");
    expect(gateMedia({ ...withToken, stationId: "sarai" } as MetroState, "rrts", "sarai")).toBeNull();
  });

  it("has nothing while the state is not known yet", () => {
    expect(gateMedia(null, "dmrc", "rajiv-chowk")).toBeNull();
  });
});

describe("gateState", () => {
  it("keeps a state that already lets the Player through, without asking again", async () => {
    const refetch = vi.fn();
    expect(await gateState(withToken, "dmrc", "rajiv-chowk", refetch)).toBe(withToken);
    expect(refetch).not.toHaveBeenCalled();
  });

  it("asks the server again before refusing, when the state has not arrived yet", async () => {
    const refetch = vi.fn(async () => withToken);
    expect(await gateState(null, "dmrc", "rajiv-chowk", refetch)).toBe(withToken);
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("asks again when a ticket was just bought elsewhere and the scene's copy is stale", async () => {
    expect(await gateState(empty, "dmrc", "rajiv-chowk", async () => withToken)).toBe(withToken);
  });

  it("keeps what it had when the server cannot answer", async () => {
    expect(await gateState(empty, "dmrc", "rajiv-chowk", async () => null)).toBe(empty);
  });
});
