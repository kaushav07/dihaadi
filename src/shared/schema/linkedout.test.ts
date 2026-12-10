import { describe, expect, it } from "vitest";
import { achievements, headlineSlots, headlineTemplates, renderHeadline, templateSlots } from "../linkedout";

describe("data/linkedout", () => {
  it("has unique ids", () => {
    for (const list of [headlineTemplates, achievements]) {
      const ids = list.map((x) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    for (const options of Object.values(headlineSlots)) {
      const ids = options.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it.each(headlineTemplates.map((t) => [t.id, t] as const))("template %s only uses known slots", (_, template) => {
    const slots = templateSlots(template);
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) expect(headlineSlots[slot], slot).toBeDefined();
  });

  it("renders a template with its chosen options", () => {
    expect(
      renderHeadline({
        templateId: "aspiring",
        values: { role: "growth-hacker", college: "iit-ask-me", year: "2024" },
      }),
    ).toBe("Aspiring Growth Hacker | Open to opportunities | Some IIT (ask me which) '2024");
  });

  it("refuses unknown templates, unknown options and missing slots", () => {
    expect(renderHeadline({ templateId: "nope", values: {} })).toBeNull();
    expect(
      renderHeadline({ templateId: "aspiring", values: { role: "ceo", college: "iit-ask-me", year: "2024" } }),
    ).toBeNull();
    expect(renderHeadline({ templateId: "aspiring", values: { role: "growth-hacker" } })).toBeNull();
  });
});
