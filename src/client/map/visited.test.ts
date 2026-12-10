import { describe, expect, it } from "vitest";
import { loadVisited, markVisited, VISITED_KEY } from "./visited";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

describe("visited cities", () => {
  it("remembers new cities once", () => {
    const s = memory();
    expect(markVisited(["delhi", "noida", null, "delhi"], s)).toEqual(["delhi", "noida"]);
    expect(markVisited(["noida", "gurugram"], s)).toEqual(["gurugram"]);
    expect([...loadVisited(s)].sort()).toEqual(["delhi", "gurugram", "noida"]);
  });

  it("shrugs off bad or missing storage", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadVisited(broken).size).toBe(0);
    expect(markVisited(["delhi"], broken)).toEqual(["delhi"]);
    expect(loadVisited(null).size).toBe(0);
    const junk = memory();
    junk.setItem(VISITED_KEY, "{not json");
    expect(loadVisited(junk).size).toBe(0);
  });
});
