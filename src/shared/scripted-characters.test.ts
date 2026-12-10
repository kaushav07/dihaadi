import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { companies } from "./companies";
import { headlineTemplates, postTemplates, renderHeadline, templateSlots } from "./linkedout";
import { roles } from "./roles";
import { characterKinds } from "./schema/scripted";
import { scriptedCharacters, scriptedPlayerId } from "./scripted-characters";

const DIR = join(import.meta.dirname, "../../data/scripted-characters");

describe("Scripted Character data", () => {
  it("has a file for every Company and none that is not loaded", () => {
    const files = readdirSync(DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(".json", ""))
      .sort();
    expect(files).toEqual(companies.map((c) => c.id));
    expect(new Set(scriptedCharacters.map((c) => c.companyId))).toEqual(new Set(files));
  });

  it("has unique ids, names and Player ids", () => {
    const n = scriptedCharacters.length;
    expect(new Set(scriptedCharacters.map((c) => c.id)).size).toBe(n);
    expect(new Set(scriptedCharacters.map((c) => c.name)).size).toBe(n);
    expect(new Set(scriptedCharacters.map((c) => c.playerId)).size).toBe(n);
  });

  it("puts HR, a manager, a coworker and a founder at every Company", () => {
    for (const company of companies) {
      const kinds = scriptedCharacters.filter((c) => c.companyId === company.id).map((c) => c.kind);
      for (const kind of characterKinds) expect(kinds, `${company.id} needs a ${kind}`).toContain(kind);
    }
  });

  it("gives every character a valid headline, Role and Post templates", () => {
    for (const c of scriptedCharacters) {
      expect(renderHeadline(c.headline), `${c.id} headline`).not.toBeNull();
      const template = headlineTemplates.find((t) => t.id === c.headline.templateId);
      expect(Object.keys(c.headline.values).sort(), `${c.id} headline slots`).toEqual(
        template ? templateSlots(template).sort() : [],
      );
      if (c.roleId)
        expect(
          roles.map((r) => r.id),
          `${c.id} role`,
        ).toContain(c.roleId);
      for (const t of c.persona.templates)
        expect(
          postTemplates.map((p) => p.id),
          `${c.id} post`,
        ).toContain(t);
    }
  });

  it("names ids after their Company and kind, and makes founders the CEO", () => {
    for (const c of scriptedCharacters) {
      expect(c.id.startsWith(`${c.companyId}-${c.kind}-`)).toBe(true);
      expect(c.playerId).toBe(scriptedPlayerId(c.id));
      if (c.kind === "founder") expect(c.level).toBe("ceo");
    }
  });
});
