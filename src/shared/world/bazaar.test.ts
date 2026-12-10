import { describe, expect, it } from "vitest";
import { generateMarket, goodsFor, marketHeight } from "./bazaar";
import { expectPlayable } from "./expect-playable";
import { npcCharacter } from "./npc-lines";
import { T } from "./tiles";
import { markets } from "./zones";

const sarojini = markets.find((m) => m.id === "sarojini-nagar-market");
if (!sarojini) throw new Error("Sarojini Nagar market missing from the data");

describe("generateMarket", () => {
  it("is deterministic", () => {
    expect(generateMarket(sarojini)).toEqual(generateMarket(sarojini));
  });

  it("differs between markets", () => {
    const other = markets.find((m) => m.id === "janpath-market");
    expect(other).toBeDefined();
    if (other) expect(generateMarket(other).deco).not.toEqual(generateMarket(sarojini).deco);
  });

  it("picks goods for a stall by its type", () => {
    expect(goodsFor("clothes-export-surplus").tile).toBe(T.clothesRack);
    expect(goodsFor("jewellery-oxidised").tile).toBe(T.jewelleryTray);
    expect(goodsFor("momos")).toMatchObject({ tile: T.momoSteamer, cart: true });
    expect(goodsFor("phone-covers").tile).toBe(T.phoneCoverBoard);
    expect(goodsFor("something-new").tile).toBe(T.handicraftStall);
  });

  it("is packed with stalls, hawkers shouting the market's lines, and a crowd", () => {
    const m = generateMarket(sarojini);
    const stalls = m.deco.filter((t) => t >= T.stallRed && t <= T.chaiCart).length;
    expect(stalls).toBeGreaterThan(40);
    const hawkers = m.npcs.filter((n) => n.sprite === 8 && n.lines);
    expect(hawkers.length).toBeGreaterThan(15);
    for (const h of hawkers) expect(sarojini.hawkerLines).toEqual(expect.arrayContaining(h.lines?.slice(1) ?? []));
    expect(hawkers.some((h) => h.lines?.[0]?.startsWith("Export surplus tops Rs 100!"))).toBe(true);
    expect(m.npcs.filter((n) => n.wander).length).toBeGreaterThanOrEqual(14);
    expect(m.signs.some((s) => s.text.startsWith("Phone cases Rs 50."))).toBe(true);
  });

  it("names its famous shops and its entrance", () => {
    const m = generateMarket(sarojini);
    const names = m.labels.map((l) => l.text);
    expect(names).toContain("Sarojini Nagar Market");
    expect(names).toContain("Babu Market covered shops");
    expect(m.doors).toEqual([{ tile: { x: 20, y: 0 }, target: "exit", label: "Exit" }]);
  });

  it("opens its top, with no exit, to sit under a street", () => {
    const m = generateMarket(sarojini, { openTop: true });
    expect(m.doors).toEqual([]);
    expect(m.collide[5]).toBe(false);
    expect(m.height).toBe(marketHeight(sarojini));
  });

  it("is playable for every market", () => {
    for (const market of markets) {
      const m = generateMarket(market);
      expect(m.height, market.id).toBe(marketHeight(market));
      expectPlayable(m, market.id);
      for (const npc of m.npcs) expect(npc.lines ?? npcCharacter(npc.lineSetId), npc.lineSetId).toBeDefined();
    }
  });
});
