import { describe, expect, it } from "vitest";
import { civilService, employerById, employers } from "../companies";
import { roles } from "../roles";
import {
  atLbsnaa,
  CIVIL_EMPLOYER_ID,
  CIVIL_ROLE_ID,
  civilCtc,
  civilOffer,
  declineService,
  joinService,
  passOut,
  postedTitle,
} from "./civil-services";

const NOW = Date.UTC(2027, 0, 5);

describe("civil services", () => {
  it("pays Pay Level 10 with DA and Delhi HRA, as the employer's trainee band says", () => {
    expect(civilCtc()).toBe(1_266_000);
    expect(civilService.levels.find((l) => l.level === "intern")?.ctcMin).toBe(civilCtc());
    expect(civilService.levels.find((l) => l.level === "junior")?.ctcMin).toBe(civilCtc());
  });

  it("is an employer jobs can name, with its own Role, but not a hiring Company", async () => {
    const { companies } = await import("../companies");
    expect(employerById(CIVIL_EMPLOYER_ID)).toBe(civilService);
    expect(employers).toContain(civilService);
    expect(companies).not.toContain(civilService);
    expect(roles.some((r) => r.id === CIVIL_ROLE_ID)).toBe(true);
  });

  it("joins only from an offer: off to LBSNAA with a probationer Job at Pay Level 10", () => {
    expect(joinService(null, NOW)).toBeNull();
    const j = joinService(civilOffer("IAS", 42, 2026), NOW);
    expect(j?.civil.stage).toBe("training");
    expect(j?.offer).toMatchObject({ companyId: CIVIL_EMPLOYER_ID, roleId: CIVIL_ROLE_ID, level: "intern" });
    expect(j?.offer.title).toContain("IAS Officer Trainee");
    expect(j?.offer.ctc).toBe(civilCtc());
    expect(joinService(j?.civil ?? null, NOW)).toBeNull();
  });

  it("keeps the Player off the map at LBSNAA until the course ends, then posts them", () => {
    const civil = joinService(civilOffer("IRS", 640, 2026), NOW)?.civil ?? null;
    const until = civil?.trainingUntil ?? 0;
    expect(until).toBeGreaterThan(NOW);
    expect(atLbsnaa(civil, NOW)).toBe(true);
    expect(passOut(civil, until - 1)).toBeNull();
    expect(atLbsnaa(civil, until)).toBe(false);
    const out = passOut(civil, until);
    expect(out?.civil.stage).toBe("posted");
    expect(out?.job).toEqual({ level: "junior", title: postedTitle("IRS") });
    expect(passOut(out?.civil ?? null, until)).toBeNull();
  });

  it("declines only an open offer", () => {
    expect(declineService(civilOffer("IPS", 300, 2026))?.stage).toBe("declined");
    expect(declineService(null)).toBeNull();
  });
});
