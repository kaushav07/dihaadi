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
  })
  .superRefine((company, ctx) => {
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
