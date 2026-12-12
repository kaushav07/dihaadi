import { Builder, type GridTile, type WalkMap } from "./neighbourhood";
import { seededRng } from "./random";
import { NPC_SPRITES, T } from "./tiles";

/**
 * A Delhi Metro station inside, generated (no art beyond the shared tileset): the concourse
 * with its ticket counter, ticket vending machines, AFC gates and escalators up to each line's
 * platform; or one line's island platform with a track either side. Doors with target "metro"
 * are the fixtures; their `metro` names which:
 *
 * - `counter`, `tvm`: buy a token or a Smart Card, recharge the card.
 * - `gate-in`, `gate-out`: the AFC gates (tap in from the free side, tap out from the paid side).
 * - `up:<lineId>`: the escalator to that line's platform. `down`: back down to the concourse.
 * - `board:up`, `board:down`: a train door on the track toward the line's last or first station.
 *
 * Namo Bharat (RRTS) has a concourse of its own with its own gates: there the counter, TVM and
 * gates are `rrts:counter`, `rrts:tvm`, `rrts:gate-in`, `rrts:gate-out` (QR ticket or NCMC card).
 * At an interchange each concourse has a passage to the other: `switch:rrts` or `switch:dmrc`.
 */

/** A concourse fixture whichever system's it is: `rrts:gate-in` and `gate-in` are both an entry gate. */
export type StationFixture = "counter" | "tvm" | "gate-in" | "gate-out";

export function stationFixture(metro: string | undefined): StationFixture | null {
  const name = metro?.startsWith("rrts:") ? metro.slice("rrts:".length) : metro;
  return name === "counter" || name === "tvm" || name === "gate-in" || name === "gate-out" ? name : null;
}

/** Which concourse to build: whose gates, and whether the other system's concourse is next door. */
export type ConcourseOptions = { system?: "dmrc" | "rrts"; interchange?: boolean };

export type StationLevel = "concourse" | "platform";

export type StationMap = WalkMap & {
  level: StationLevel;
  /** Concourse: the row of the gate line (paid area above, free area below). */
  gateRow: number;
  /** Platform: the rows the trains stand on, each two tiles tall: [top track, bottom track]. */
  trackRows: [number, number];
  /** Concourse: where each escalator's line board hangs (over its door). Platform: the departure board. */
  boards: { tile: GridTile; lineId?: string }[];
  /** Where a Player stands after coming off a train on the top or bottom track. */
  alight: { up: GridTile; down: GridTile };
  /** In the paid area at the foot of the escalators (concourse) or the escalator (platform). */
  paidSpawn: GridTile;
};

export const CONCOURSE_WIDTH = 22;
export const CONCOURSE_HEIGHT = 16;
export const PLATFORM_WIDTH = 24;
export const PLATFORM_HEIGHT = 12;
/** Platform columns where trains open their doors. */
export const TRAIN_DOOR_XS = [4, 8, 12, 16, 20];

function finish(b: Builder, extra: Omit<StationMap, keyof WalkMap>, spawn: GridTile): StationMap {
  return {
    width: b.width,
    height: b.height,
    ground: b.ground,
    build: b.build,
    deco: b.deco,
    collide: b.collide,
    buildings: [],
    doors: b.doors,
    npcs: b.npcs,
    signs: b.signs,
    spawn,
    ...extra,
  };
}

/** Puts a metro fixture door at a tile, facing up when the Player walks down into it. */
function fixture(b: Builder, x: number, y: number, tile: number, metro: string, label: string, facing?: "up"): void {
  b.overlay(x, y, tile, true);
  b.reserve(x, facing === "up" ? y - 1 : y + 1);
  b.doors.push({ tile: { x, y }, target: "metro", metro, label, ...(facing ? { facing } : {}) });
}

/** The concourse: escalators to `lineIds` along the top, gates across the middle, the way out below. */
export function generateConcourse(
  stationId: string,
  lineIds: { id: string; name: string }[],
  opts: ConcourseOptions = {},
): StationMap {
  const W = CONCOURSE_WIDTH;
  const H = CONCOURSE_HEIGHT;
  const rrts = opts.system === "rrts";
  const at = rrts ? "rrts:" : "";
  const rng = seededRng(`station:${stationId}:concourse${rrts ? ":rrts" : ""}`);
  const b = new Builder(W, H, rng);
  b.paint(1, 1, W - 2, H - 2, T.marble);
  for (let x = 1; x < W - 1; x++) b.solid(x, 1, T.stationWall);

  // Escalators up to each line's platform, evenly along the top wall.
  const boards: StationMap["boards"] = [];
  const n = Math.max(1, lineIds.length);
  lineIds.forEach((line, i) => {
    const x = Math.round(((i + 1) * (W - 1)) / (n + 1));
    fixture(b, x, 1, T.escalator, `up:${line.id}`, line.name);
    boards.push({ tile: { x, y: 1 }, lineId: line.id });
  });

  // The gate line: a glass barrier with two entry and two exit gates.
  const gateRow = 7;
  const entry = [8, 9];
  const exit = [12, 13];
  for (let x = 1; x < W - 1; x++) if (!entry.includes(x) && !exit.includes(x)) b.solid(x, gateRow, T.glassWall);
  for (const x of entry) fixture(b, x, gateRow, T.turnstile, `${at}gate-in`, "Entry");
  for (const x of exit) fixture(b, x, gateRow, T.turnstile, `${at}gate-out`, "Exit", "up");
  if (rrts) {
    b.sign(10, gateRow, "Namo Bharat AFC gates. QR ticket scan karo, ya NCMC card tap. Metro token yahan nahi chalta.");
    b.sign(11, gateRow, "Exit: QR scan ya card tap. Premium coach ka QR alag hota hai.");
  } else {
    b.sign(10, gateRow, "AFC gates. Card or token, tap karo. Bina tap ke andar nahi, bahar bhi nahi.");
    b.sign(11, gateRow, "Exit gates: tap out here. Smart card pe 10% off, off-peak mein 20%.");
  }

  // The free side: customer care on the left, ticket machines on the right, the way out below.
  for (const x of [2, 4]) b.solid(x, 10, T.counter);
  fixture(b, 3, 10, T.counter, `${at}counter`, rrts ? "Namo Bharat Ticket Office" : "Customer Care");
  b.npc(3, 9, NPC_SPRITES.officeWoman, "station.ticket-counter", false, "down");
  for (const x of [2, 3, 4]) b.reserve(x, 9);
  b.solid(1, 9, T.glassWall);
  b.solid(5, 9, T.glassWall);
  fixture(b, 18, 10, T.displayCase, `${at}tvm`, rrts ? "QR Ticket Machine" : "Ticket Vending Machine");
  fixture(b, 19, 10, T.displayCase, `${at}tvm`, rrts ? "QR Ticket Machine" : "Ticket Vending Machine");
  b.sign(
    17,
    10,
    rrts
      ? "QR ticket machine: kahan tak, standard ya premium. Phone pe bhi milta hai."
      : "TVM: token by distance, card recharge. Notes thoda seedha karke daalo.",
  );
  b.overlay(1, 13, T.plantPot, true);
  b.overlay(W - 2, 13, T.plantPot, true);
  b.overlay(6, 13, T.bench, true);
  b.overlay(15, 13, T.bench, true);
  const out = [10, 11];
  for (const x of out) {
    b.overlay(x, H - 1, T.exitDoor, true);
    b.reserve(x, H - 2);
    b.doors.push({ tile: { x, y: H - 1 }, target: "exit", label: "Way out", facing: "up" });
  }

  // At an interchange, a passage across to the other system's concourse and its own gates.
  if (opts.interchange) {
    const x = 16;
    b.overlay(x, H - 1, T.exitDoor, true);
    b.reserve(x, H - 2);
    b.doors.push({
      tile: { x, y: H - 1 },
      target: "metro",
      metro: rrts ? "switch:dmrc" : "switch:rrts",
      label: rrts ? "Delhi Metro" : "Namo Bharat (RRTS)",
      facing: "up",
    });
    b.sign(
      x + 1,
      H - 1,
      rrts ? "← Delhi Metro: alag gate, token ya card." : "Namo Bharat (RRTS) →: alag gate, QR ya NCMC card.",
    );
  }

  // People: a guard at the gates, commuters on both sides.
  b.npc(11, gateRow + 1, NPC_SPRITES.guard, "station.guard", false, "down");
  b.npc(6, 11, NPC_SPRITES.officeGuy, "station.commuter", true);
  b.npc(14, 12, NPC_SPRITES.student, "station.commuter", true);
  b.npc(16, 9, NPC_SPRITES.uncle, "station.commuter", true);
  b.npc(5, 4, NPC_SPRITES.officeWoman, "station.commuter", true);
  b.npc(16, 5, NPC_SPRITES.aunty, "station.commuter", true);

  const firstUp = boards[0]?.tile.x ?? 10;
  return finish(
    b,
    {
      level: "concourse",
      gateRow,
      trackRows: [0, 0],
      boards,
      alight: { up: { x: 10, y: 3 }, down: { x: 10, y: 3 } },
      paidSpawn: { x: firstUp, y: 2 },
    },
    { x: 10, y: H - 2 },
  );
}

/** One line's island platform: a track along the top (toward the last station), one along the bottom. */
export function generatePlatform(stationId: string, lineId: string): StationMap {
  const W = PLATFORM_WIDTH;
  const H = PLATFORM_HEIGHT;
  const rng = seededRng(`station:${stationId}:${lineId}`);
  const b = new Builder(W, H, rng);
  b.paint(1, 1, W - 2, H - 2, T.marble);
  const top = 1;
  const bottom = 9;
  for (const row of [top, bottom])
    for (let y = row; y < row + 2; y++)
      for (let x = 1; x < W - 1; x++) {
        b.ground[b.i(x, y)] = T.concrete;
        b.collide[b.i(x, y)] = true;
      }
  // The yellow line along each edge.
  b.paint(1, top + 2, W - 2, 1, T.sandstoneFloor);
  b.paint(1, bottom - 1, W - 2, 1, T.sandstoneFloor);
  for (const x of TRAIN_DOOR_XS) {
    b.doors.push({ tile: { x, y: top + 1 }, target: "metro", metro: "board:up", label: "Train" });
    b.reserve(x, top + 2);
    b.doors.push({ tile: { x, y: bottom }, target: "metro", metro: "board:down", label: "Train", facing: "up" });
    b.reserve(x, bottom - 1);
  }

  // The escalator down, in the middle of the island, with the departure board over it.
  for (const x of [11, 12]) b.solid(x, 5, T.escalator);
  fixture(b, 11, 6, T.escalator, "down", "Concourse");
  b.solid(12, 6, T.escalator);
  b.sign(12, 6, "Escalator: concourse, interchange aur exit neeche. Left side khaali rakho, chalne walon ke liye.");
  for (const x of [3, 4, 19, 20]) b.overlay(x, 5, T.bench, true);

  // Commuters waiting at the edge for their train, and one pacing.
  b.npc(6, 4, NPC_SPRITES.officeGuy, "station.commuter", false, "up");
  b.npc(14, 4, NPC_SPRITES.student, "station.commuter", false, "up");
  b.npc(9, 7, NPC_SPRITES.aunty, "station.commuter", false, "down");
  b.npc(18, 7, NPC_SPRITES.officeWoman, "station.commuter", false, "down");
  b.npc(16, 5, NPC_SPRITES.uncle, "station.commuter", true);
  b.npc(7, 6, NPC_SPRITES.guard, "station.guard", false, "down");

  return finish(
    b,
    {
      level: "platform",
      gateRow: 0,
      trackRows: [top, bottom],
      boards: [{ tile: { x: 12, y: 5 }, lineId }],
      alight: { up: { x: 12, y: top + 2 }, down: { x: 12, y: bottom - 1 } },
      paidSpawn: { x: 11, y: 7 },
    },
    { x: 11, y: 7 },
  );
}
