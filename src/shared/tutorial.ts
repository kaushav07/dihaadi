/**
 * The first-day tutorial: a few light, skippable hints that walk a new Player from Mummy's welcome
 * call to their first metro ride, the office, a meal and the phone. Progress lives in the economy
 * document (`tutorial`), so a reload carries on from the same step. Lives made before the tutorial
 * existed start it as done.
 */

export const TUTORIAL_STEPS = [
  "welcome",
  "door",
  "metro-token",
  "metro-tap",
  "metro-ride",
  "office",
  "eat",
  "phone",
] as const;
export type TutorialStepId = (typeof TUTORIAL_STEPS)[number];

/** `step` is the index of the hint showing; `done` once every step is passed or the tutorial skipped. */
export type Tutorial = { step: number; done: boolean; skipped: boolean };

export const TUTORIAL_START: Tutorial = { step: 0, done: false, skipped: false };
export const TUTORIAL_DONE: Tutorial = { step: TUTORIAL_STEPS.length, done: true, skipped: false };

export function isTutorialStep(s: string): s is TutorialStepId {
  return (TUTORIAL_STEPS as readonly string[]).includes(s);
}

/** The step showing, or null when the tutorial is over. */
export function currentStep(t: Tutorial): TutorialStepId | null {
  return t.done ? null : (TUTORIAL_STEPS[t.step] ?? null);
}

/**
 * Marks `step` passed. Only the step showing moves the tutorial on; an earlier one is a no-op (a
 * retried request), and a later one cannot be skipped to.
 */
export function passStep(t: Tutorial, step: TutorialStepId): Tutorial {
  if (currentStep(t) !== step) return t;
  const next = t.step + 1;
  return { ...t, step: next, done: next >= TUTORIAL_STEPS.length };
}

export function skipTutorial(t: Tutorial): Tutorial {
  return t.done ? t : { step: TUTORIAL_STEPS.length, done: true, skipped: true };
}

/** A stored value from an older or hand-edited document, made safe. */
export function normalizeTutorial(raw: Partial<Tutorial> | null | undefined): Tutorial {
  if (!raw || typeof raw.step !== "number") return TUTORIAL_DONE;
  const step = Math.max(0, Math.min(TUTORIAL_STEPS.length, Math.floor(raw.step)));
  const done = raw.done === true || step >= TUTORIAL_STEPS.length;
  return { step: done ? TUTORIAL_STEPS.length : step, done, skipped: raw.skipped === true };
}

export type Hint = {
  /** Short Hinglish line shown in the hint bar. */
  text: string;
  /** What to point at: the phone button, the door (down), or nothing. */
  point: "phone" | "down" | "map" | null;
};

/** The hint for each step: short, friendly, and only says what to do next. */
export const HINTS: Record<TutorialStepId, Hint> = {
  welcome: { text: "Mummy ka call aaya hai! Uthao, unse baat karo.", point: null },
  door: { text: "Chalo, bahar nikalte hain. Neeche darwaze tak chalo.", point: "down" },
  "metro-token": {
    text: "Metro station chalo (map se ya paidal). Counter pe token lo, ya Smart Card.",
    point: "map",
  },
  "metro-tap": { text: "Token mil gaya! Ab gate pe tap karke andar jao.", point: null },
  "metro-ride": { text: "Platform pe train pakdo. Dilli Metro, aapka swagat hai!", point: null },
  office: { text: "Office pahuncho, ya ghar ke laptop pe LinkedOut kholo aur naukri dhoondo.", point: "map" },
  eat: { text: "Pet mein chuhe daud rahe hain? Kisi dukaan ya thele pe kuch khao.", point: null },
  phone: { text: "Last step: phone kholo aur apps dekho. Paisa, dost, Passport, sab yahin hai.", point: "phone" },
};

/** Mummy's welcome call, line by line. */
export const MUMMY_WELCOME: readonly string[] = [
  "Hello beta! Pahunch gaye Dilli? Khana khaya?",
  "Dekho, metro mein token lena, card ho toh aur achha. Dhakka-mukki mein phone sambhal ke.",
  "Office ka pata kar lena, aur LinkedOut pe profile achhi banana. Sharma ji ka beta bhi wahin hai.",
  "Aur haan, phone mein sab apps hain: paise ka hisaab, dost, sab. Roz call karna!",
];
