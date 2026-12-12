import { describe, expect, it } from "vitest";
import { APPROACH, BOARD_CHARS, boardLine, boardText, canBoard, DWELL, LEAVE, trainPhase } from "./platform";

describe("train at the platform", () => {
  const call = { at: 600, inMinutes: 0 };

  it("arrives, opens its doors, closes them and leaves", () => {
    expect(trainPhase(call, 600 - APPROACH - 1).phase).toBe("away");
    expect(trainPhase(call, 600 - APPROACH / 2)).toMatchObject({ phase: "arriving" });
    expect(canBoard(trainPhase(call, 601))).toBe(true);
    expect(trainPhase(call, 600 + DWELL - 0.1)).toMatchObject({ phase: "stopped", doors: "closing" });
    expect(canBoard(trainPhase(call, 600 + DWELL - 0.1))).toBe(false);
    expect(trainPhase(call, 600 + DWELL + LEAVE / 2)).toMatchObject({ phase: "leaving" });
    expect(trainPhase(call, 600 + DWELL + LEAVE + 1).phase).toBe("away");
    expect(trainPhase(undefined, 600).phase).toBe("away");
  });

  it("writes the board", () => {
    expect(boardText({ at: 610, inMinutes: 7.2 }, 602.8)).toBe("8 min");
    expect(boardText({ at: 600, inMinutes: 0 }, 601)).toBe("Now boarding");
    expect(boardText({ at: 600, inMinutes: 0 }, 600 + DWELL + LEAVE / 2)).toBe("Departing");
    expect(boardText(undefined, 601)).toBe("No more trains today");
    expect(boardText({ at: 610, inMinutes: 7.2, delayed: true }, 602.8)).toBe("8 min fog");
    // Overnight: the first train's time, not "153 min".
    expect(boardText({ at: 1800, inMinutes: 153 }, 1647)).toBe("First 06:00");
  });
});

describe("boardLine", () => {
  it("cuts a long terminus so the status stays on the board", () => {
    for (const status of ["Doors closing", "No more trains today", "12 min fog", "First 06:00"]) {
      const line = boardLine("▼", "Sarai Kale Khan - Nizamuddin", status);
      expect(line.length).toBeLessThanOrEqual(BOARD_CHARS);
      expect(line.endsWith(status)).toBe(true);
      expect(line.startsWith("▼ Sarai")).toBe(true);
    }
  });

  it("lines statuses up in one column when there is room", () => {
    const a = boardLine("▲", "Modipuram", "4 min");
    const b = boardLine("▼", "Sarai Kale Khan - Nizamuddin", "Departing");
    expect(a.indexOf("4 min")).toBe(b.indexOf("Departing"));
  });
});
