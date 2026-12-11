import { mulberry32, xmur3 } from "../../world/random";

export const LIGHTS = ["red", "amber", "green", "blue"] as const;
export type Light = (typeof LIGHTS)[number];

export type Cable = { id: string; label: string; colour: string };

/** The cables behind the router and what each is for. The clue names one. */
export const CABLES: (Cable & { clue: string })[] = [
  { id: "power", label: "Power adapter", colour: "black", clue: "Bijli wali kaali taar" },
  { id: "dsl", label: "Phone/DSL line", colour: "grey", clue: "Phone line wali bhoori taar" },
  { id: "lan", label: "LAN cable", colour: "yellow", clue: "Peeli LAN wali taar" },
  { id: "fibre", label: "Fibre wire", colour: "green", clue: "Hari fibre wali taar, bahut nazuk" },
];

export const WIFI_LIVES = 3;
export const WIFI_ROUNDS = 3;

export type WifiPuzzle = {
  /** The cable the Player must pull out and push back in. */
  cable: string;
  clue: string;
  /** The reboot sequences, one per round, growing longer. */
  rounds: Light[][];
};

export function makeWifi(seed: string): WifiPuzzle {
  const rng = mulberry32(xmur3(seed));
  const cable = CABLES[Math.floor(rng() * CABLES.length)] as (typeof CABLES)[number];
  const rounds: Light[][] = [];
  for (let r = 0; r < WIFI_ROUNDS; r++) {
    const seq: Light[] = [];
    for (let i = 0; i < 3 + r; i++) seq.push(LIGHTS[Math.floor(rng() * LIGHTS.length)] as Light);
    rounds.push(seq);
  }
  return { cable: cable.id, clue: cable.clue, rounds };
}

/** Whether a pressed light is the next one expected; and whether that finished the round. */
export function pressLight(seq: Light[], pressed: Light[], light: Light): "right" | "done" | "wrong" {
  if (seq[pressed.length] !== light) return "wrong";
  return pressed.length + 1 === seq.length ? "done" : "right";
}

/** Score 0 to 100: a clean fix is 100, each mistake costs 20. Zero lives left is a failure. */
export function wifiScore(mistakes: number, solved: boolean): number {
  if (!solved) return Math.max(0, 30 - 10 * mistakes);
  return Math.max(0, 100 - 20 * mistakes);
}
