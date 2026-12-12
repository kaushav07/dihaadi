import { courseById } from "../../shared/learning";
import type { Db } from "../db";
import { learningStore } from "./store";

/** The answer while a course is running: which course, and when the class ends. */
export type InClass = { error: "in_class"; course: string; endsAt: number };

/**
 * Whether the Player is in class now: a paid course sitting that has not ended. Work, gigs and
 * travel wait for it (or for `POST /learning/cancel`), and so does an exam coaching class;
 * self-study at home or at the library does not count.
 */
export async function inClass(db: Db, playerId: string, now: number): Promise<InClass | null> {
  const open = await learningStore(db).open(playerId);
  if (!open || open.endsAt.getTime() <= now) return null;
  // A UPSC or CAT coaching class holds the Player like a course; studying at home or the library does not.
  const examClass = open.kind === "exam" && (open.courseId ?? "").endsWith(":class");
  if (open.kind !== "course" && !examClass) return null;
  return {
    error: "in_class",
    course: examClass
      ? `${open.courseId?.startsWith("cat") ? "CAT" : "UPSC"} coaching class`
      : (courseById(open.courseId ?? "")?.name ?? "Course"),
    endsAt: open.endsAt.getTime(),
  };
}
