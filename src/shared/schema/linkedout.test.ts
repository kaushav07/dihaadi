import { describe, expect, it } from "vitest";
import {
  achievements,
  dmSlots,
  dmTemplateSlots,
  dmTemplates,
  headlineSlots,
  headlineTemplates,
  postTemplates,
  reactions,
  renderDm,
  renderHeadline,
  renderPost,
  templateSlots,
} from "../linkedout";

describe("data/linkedout DMs", () => {
  it("has unique template and option ids", () => {
    const ids = dmTemplates.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const options of Object.values(dmSlots)) {
      const optionIds = options.map((o) => o.id);
      expect(new Set(optionIds).size).toBe(optionIds.length);
    }
  });

  it("has openers and replies", () => {
    expect(dmTemplates.some((t) => t.kind === "opener")).toBe(true);
    expect(dmTemplates.some((t) => t.kind === "reply")).toBe(true);
  });

  it.each(dmTemplates.map((t) => [t.id, t] as const))("template %s only uses known slots", (_, template) => {
    for (const slot of dmTemplateSlots(template)) expect(dmSlots[slot], slot).toBeDefined();
  });

  it("renders every template with the first option of each slot", () => {
    for (const template of dmTemplates) {
      const values = Object.fromEntries(dmTemplateSlots(template).map((s) => [s, dmSlots[s]?.[0]?.id ?? ""]));
      expect(renderDm({ templateId: template.id, values }), template.id).not.toBeNull();
    }
  });

  it("refuses unknown templates, options and missing slots", () => {
    expect(renderDm({ templateId: "nope", values: {} })).toBeNull();
    expect(
      renderDm({ templateId: "pfa-cv", values: { attachment: "cv", deadline: "never", thanks: "thanks" } }),
    ).toBeNull();
    expect(renderDm({ templateId: "pfa-cv", values: { attachment: "cv" } })).toBeNull();
  });
});

describe("data/linkedout", () => {
  it("has unique ids", () => {
    for (const list of [headlineTemplates, postTemplates, reactions, achievements]) {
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

  it("has 20 to 30 Post templates", () => {
    expect(postTemplates.length).toBeGreaterThanOrEqual(20);
    expect(postTemplates.length).toBeLessThanOrEqual(30);
  });

  it.each(postTemplates.map((t) => [t.id, t] as const))("Post template %s only uses known slots", (_, template) => {
    const slots = templateSlots(template);
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) expect(headlineSlots[slot], slot).toBeDefined();
  });

  it("renders every Post template with the first option of each slot, within the length cap", () => {
    for (const template of postTemplates) {
      const values = Object.fromEntries(templateSlots(template).map((s) => [s, headlineSlots[s]?.[0]?.id ?? ""]));
      const text = renderPost({ templateId: template.id, values });
      expect(text, template.id).not.toBeNull();
      expect(text?.length ?? 0).toBeLessThanOrEqual(500);
    }
  });

  it("refuses an unknown Post template or option", () => {
    expect(renderPost({ templateId: "nope", values: {} })).toBeNull();
    expect(renderPost({ templateId: "unpopular-opinion", values: { "hot-take": "free text" } })).toBeNull();
  });

  it("has a fixed set of reactions", () => {
    expect(reactions.map((r) => r.id)).toContain("chai-pe-charcha");
  });
});
