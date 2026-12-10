/**
 * Landmarks drawn on the diorama map. Each sits beside a metro station (`near`), nudged by
 * `dx`/`dy` map units so it does not cover the pin. Tapping one squashes it and shows `fact`.
 * `icon` picks the little drawing (see MapBoard).
 */
export type LandmarkIcon =
  | "gate"
  | "fort"
  | "minar"
  | "lotus"
  | "temple"
  | "tomb"
  | "towers"
  | "mall"
  | "park"
  | "track";

export type Landmark = {
  id: string;
  name: string;
  near: string;
  dx: number;
  dy: number;
  icon: LandmarkIcon;
  fact: string;
};

export const LANDMARKS: readonly Landmark[] = [
  {
    id: "india-gate",
    name: "India Gate",
    near: "central-secretariat",
    dx: 15,
    dy: 12,
    icon: "gate",
    fact: "42 m tall, opened 1931. Ice-cream wala yahin milega.",
  },
  {
    id: "red-fort",
    name: "Red Fort",
    near: "lal-quila",
    dx: 13,
    dy: -6,
    icon: "fort",
    fact: "Lal Qila: light and sound show every evening.",
  },
  {
    id: "qutub-minar",
    name: "Qutub Minar",
    near: "qutab-minar",
    dx: 11,
    dy: 8,
    icon: "minar",
    fact: "73 m, 379 steps. Upar jaana mana hai.",
  },
  {
    id: "lotus-temple",
    name: "Lotus Temple",
    near: "kalkaji-mandir",
    dx: 5,
    dy: -13,
    icon: "lotus",
    fact: "27 marble petals. Shoes outside, please.",
  },
  {
    id: "akshardham",
    name: "Akshardham",
    near: "akshardham",
    dx: 9,
    dy: 10,
    icon: "temple",
    fact: "Water show after sunset. Phone jama karo.",
  },
  {
    id: "humayuns-tomb",
    name: "Humayun's Tomb",
    near: "jawaharlal-nehru-stadium",
    dx: 16,
    dy: -6,
    icon: "tomb",
    fact: "The Taj Mahal's older cousin, from 1570.",
  },
  {
    id: "cyber-hub",
    name: "Cyber Hub",
    near: "cyber-city",
    dx: -20,
    dy: 12,
    icon: "towers",
    fact: "Chai ₹280, emotions free.",
  },
  {
    id: "mall-of-india",
    name: "DLF Mall of India",
    near: "noida-sector-18",
    dx: 12,
    dy: -12,
    icon: "mall",
    fact: "Ek hi mall mein poora din. Parking dhoondhte dhoondhte.",
  },
  {
    id: "swarna-jayanti-park",
    name: "Swarna Jayanti Park",
    near: "shaheed-sthal",
    dx: -14,
    dy: 14,
    icon: "park",
    fact: "Indirapuram's lungs. Sunday cricket, chaat after.",
  },
  {
    id: "buddh-circuit",
    name: "Buddh Circuit",
    near: "knowledge-park-ii",
    dx: 22,
    dy: 16,
    icon: "track",
    fact: "India's old F1 track. Ab bikers ka adda.",
  },
  {
    id: "surajkund",
    name: "Surajkund",
    near: "old-faridabad",
    dx: -24,
    dy: -6,
    icon: "park",
    fact: "Surajkund Mela every February: crafts from every state.",
  },
];
