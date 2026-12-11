import { describe, expect, it } from "vitest";
import { ALL_SEATS } from "../cinema";
import { expectPlayable } from "./expect-playable";
import { generateCinemaHall, generateMallShop } from "./mall-rooms";
import { openMallShops } from "./mall-shops";
import { reachableFrom } from "./neighbourhood";
import { T } from "./tiles";
import { malls } from "./zones";

const mall = (id: string) => {
  const m = malls.find((x) => x.id === id);
  if (!m) throw new Error(id);
  return m;
};

describe("mall shop rooms", () => {
  it("builds a playable room for every open shop, with a cashier selling its menu", () => {
    const seen = new Set<string>();
    for (const m of malls)
      for (const shop of openMallShops(m)) {
        if (shop.category === "food" || shop.category === "cafe") continue;
        if (shop.category === "multiplex" || shop.category === "snacks") continue;
        // Every category once, and every shop of a few malls.
        if (seen.has(shop.category) && !["select-citywalk", "v3s-mall", "parsvnath-inderlok"].includes(m.id)) continue;
        seen.add(shop.category);
        const room = generateMallShop(m, shop);
        expectPlayable(room, `${m.id}/${shop.name}`);
        const cashier = room.npcs.find((n) => n.shop === `mall:${m.id}/${shop.name}`);
        expect(cashier, `${m.id}/${shop.name} cashier`).toBeDefined();
        expect(room.title).toBe(shop.name);
      }
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });

  it("furnishes by what the shop sells, the same every time", () => {
    const citywalk = mall("select-citywalk");
    const shops = openMallShops(citywalk);
    const hm = shops.find((s) => s.name === "H&M");
    const croma = shops.find((s) => s.category === "electronics");
    if (!hm || !croma) throw new Error("shops");
    const clothes = generateMallShop(citywalk, hm);
    expect(clothes.deco).toContain(T.shopRack);
    expect(clothes.deco).toContain(T.trialRoom);
    expect(generateMallShop(citywalk, croma).deco).toContain(T.tvWall);
    expect(generateMallShop(citywalk, hm)).toEqual(clothes);
  });

  it("leaves a dying mall's shops half empty and on closing-down sale", () => {
    const dying = malls.filter((m) => m.status === "dying");
    let empty = 0;
    for (const m of dying.slice(0, 8))
      for (const shop of openMallShops(m).filter(
        (s) => !["food", "cafe", "multiplex", "snacks"].includes(s.category),
      )) {
        const room = generateMallShop(m, shop);
        empty += room.deco.filter((t) => t === T.emptyRack || t === T.dustSheet).length;
        expect(room.signs.some((s) => /CLOSING|clearance/i.test(s.text))).toBe(true);
      }
    expect(empty).toBeGreaterThan(0);
  });
});

describe("cinema hall", () => {
  it("seats 96 facing the screen, the Player's seat free and reachable, the rest blocking", () => {
    const v3s = mall("v3s-mall");
    const taken = new Set(["A1", "E5", "E6"]);
    const hall = generateCinemaHall(v3s, 3, taken, "E7");
    expectPlayable(hall, "hall");
    expect(Object.keys(hall.seats)).toEqual([...ALL_SEATS]);
    const at = (t: { x: number; y: number }) => t.y * hall.width + t.x;
    const mine = hall.seats.E7;
    if (!mine) throw new Error("no seat");
    expect(hall.collide[at(mine)]).toBe(false);
    expect(reachableFrom(hall, hall.spawn).has(at(mine))).toBe(true);
    const e5 = hall.seats.E5;
    if (!e5) throw new Error("no seat");
    expect(hall.deco[at(e5)]).toBe(T.cinemaSeatTaken);
    expect(hall.collide[at(e5)]).toBe(true);
    expect(hall.build.slice(hall.width, hall.width * 2)).toContain(T.screen);
  });
});
