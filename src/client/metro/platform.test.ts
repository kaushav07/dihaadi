import { describe, expect, it } from "vitest";
import { APPROACH, BOARD_COLUMNS, boardRow, boardText, canBoard, DWELL, LEAVE, trainPhase } from "./platform";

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

describe("boardRow", () => {
  it("fits a long terminus and the status inside the board", () => {
    const row = boardRow("▼", "Sarai Kale Khan - Nizamuddin", "Now boarding", false);
    expect(row.length).toBe(BOARD_COLUMNS);
    expect(row.endsWith("Now boarding")).toBe(true);
    expect(row).toContain("…");
  });

  it("keeps a short name whole", () => {
    expect(boardRow("▲", "Modipuram", "3 min", false)).toMatch(/^▲ Modipuram +3 min$/);
  });

  it("says trains end here at the line's end, not the station's own name", () => {
    expect(boardRow("▲", "New Delhi", "", true)).toBe("▲ Terminus: trains end here");
  });
});
