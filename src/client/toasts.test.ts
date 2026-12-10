import { describe, expect, it } from "vitest";
import { addToast, MAX_TOASTS, type Toast } from "./toasts";

const t = (id: number): Toast => ({ id, text: `t${id}`, tone: "gold", icon: "!" });

describe("addToast", () => {
  it("puts the newest first", () => {
    expect(addToast([t(1)], t(2)).map((x) => x.id)).toEqual([2, 1]);
  });
  it(`keeps at most ${MAX_TOASTS}`, () => {
    let list: Toast[] = [];
    for (let i = 1; i <= 5; i++) list = addToast(list, t(i));
    expect(list.map((x) => x.id)).toEqual([5, 4, 3]);
  });
});
