import { z } from "zod";
import { idSchema } from "./skills";

/** The Level ladder every Company shares; each Company gives the rungs its own titles. */
export const levelIds = ["intern", "junior", "mid", "senior", "lead", "manager", "director", "vp", "ceo"] as const;
export type LevelId = (typeof levelIds)[number];

export const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const weekdaySchema = z.enum(weekdays);
export type Weekday = z.infer<typeof weekdaySchema>;

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use 24h HH:MM");

const levelSchema = z.object({
  level: z.enum(levelIds),
  /** The Company's own title for this Level. */
  title: z.string().min(1),
  /** CTC band in INR per year (an Intern's is the stipend annualised). */
  ctcMin: z.number().int().positive(),
  ctcMax: z.number().int().positive(),
});

/** Fresher pay in rupees a year: 2026 Delhi NCR entry level, from data entry to a good trainee batch. */
export const FRESHER_CTC_MIN = 200_000;
export const FRESHER_CTC_MAX = 500_000;

/**
 * An entry-level opening a Company hires for every month, open to any Background: trainee
 * batches, support desks, manual QA, data entry. Unlike Level Postings its Skills may be empty
 * (anyone can apply) and it never asks for Tenure; better ones ask for a little of a Skill.
 */
export const fresherOpeningSchema = z.object({
  id: idSchema,
  title: z.string().min(1),
  track: z.enum(["trainee", "support", "qa", "data-entry", "web"]),
  /** The Role it hires into when the track's Role does not fit, e.g. an audit trainee batch. */
  roleId: idSchema.optional(),
  ctcMin: z.number().int().min(FRESHER_CTC_MIN).max(FRESHER_CTC_MAX),
  ctcMax: z.number().int().min(FRESHER_CTC_MIN).max(FRESHER_CTC_MAX),
  /** Minimal: none for support and data entry, a low level of one or two for trainee batches. */
  skills: z.array(z.object({ skillId: idSchema, minLevel: z.number().int().min(1).max(5) })).max(2),
});

export type FresherOpening = z.infer<typeof fresherOpeningSchema>;

const shiftSchema = z.object({
  name: z.string().min(1),
  start: timeSchema,
  end: timeSchema,
});

const breakSchema = z.object({
  name: z.string().min(1),
  start: timeSchema,
  minutes: z.number().int().positive(),
});

const weekOffSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fixed"), days: z.array(weekdaySchema).min(1) }),
  /** Off days move around the week with the roster. */
  z.object({ kind: z.literal("rotational"), offDaysPerWeek: z.number().int().min(1).max(3) }),
]);

export const workScheduleSchema = z.object({
  weekOff: weekOffSchema,
  shifts: z.array(shiftSchema).min(1),
  /** How the Player moves between shifts when there are several. */
  shiftRotation: z.enum(["none", "weekly"]),
  breaks: z.array(breakSchema),
  wfhDays: z.array(weekdaySchema),
});

export type WorkSchedule = z.infer<typeof workScheduleSchema>;

export const companySchema = z
  .object({
    id: idSchema,
    name: z.string().min(1),
    parodyOf: z.string().min(1),
    tagline: z.string().min(1),
    /** Id of the NCR Map hub the office stands in. */
    officeHubId: idSchema,
    levels: z.array(levelSchema).length(levelIds.length),
    workSchedule: workScheduleSchema,
    leaveBalance: z.object({
      casual: z.number().int().min(0),
      sick: z.number().int().min(0),
      earned: z.number().int().min(0),
    }),
    noticePeriodDays: z.number().int().min(0),
    /** Variable pay as a percentage of CTC. */
    variablePayPercent: z.number().min(0).max(100),
    /** Entry-level openings, open every month to every Background. */
    freshers: z.array(fresherOpeningSchema).default([]),
  })
  .superRefine((company, ctx) => {
    for (const [i, f] of company.freshers.entries()) {
      if (f.ctcMin > f.ctcMax) {
        ctx.addIssue({ code: "custom", message: `${f.id}: ctcMin above ctcMax`, path: ["freshers", i] });
      }
    }
    const { weekOff, wfhDays } = company.workSchedule;
    if (weekOff.kind === "fixed") {
      const clash = wfhDays.filter((d) => weekOff.days.includes(d));
      if (clash.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: `WFH on a week-off: ${clash.join(", ")}`,
          path: ["workSchedule", "wfhDays"],
        });
      }
    }
  });

export type Company = z.infer<typeof companySchema>;
