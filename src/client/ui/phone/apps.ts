/** The apps on the Player's phone, in home-screen order. */
export const PHONE_APPS = [
  "whatsupp",
  "instaglam",
  "linkedout",
  "work",
  "kaamchalu",
  "yaar",
  "kahaani",
  "rishte",
  "diary",
  "paisa",
  "ghar",
  "rasoi",
  "chauka",
  "kaamdhanda",
  "padhai",
  "passport",
  "raat",
  "ugao",
  "jugaad",
  "taiyari",
  "maaps",
  "zwiggy",
  "zeptoh",
  "ubar",
  "oldx",
  "gaadi",
  "rapid-qr",
  "jhola",
  "zwiggy-partner",
  "zeptoh-rider",
  "rapidoo",
  "ubar-driver",
  "calendar",
  "settings",
] as const;

export type PhoneApp = (typeof PHONE_APPS)[number];

export type AppLook = {
  label: string;
  /** Icon tile gradient, top to bottom. */
  colours: [string, string];
  /** One or more SVG paths on a 24px grid, drawn as a thick white stroke. Original glyphs, no logos. */
  path: string;
  /** The app's own header colour. */
  header: string;
};

export const APP_LOOKS: Record<PhoneApp, AppLook> = {
  whatsupp: {
    label: "WhatsUpp",
    colours: ["#5ef08a", "#159447"],
    path: "M5 19l1.2-3.6A7.5 7.5 0 1 1 9 18.4zM9 10h6M9 13h4",
    header: "#14804a",
  },
  instaglam: {
    label: "Instaglam",
    colours: ["#ffb347", "#c2189b"],
    path: "M4 8h3l2-3h6l2 3h3v11H4zM12 10.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19 3l.6 1.4L21 5l-1.4.6L19 7l-.6-1.4L17 5l1.4-.6z",
    header: "#b0177f",
  },
  linkedout: {
    label: "LinkedOut",
    colours: ["#5aa8ff", "#1757b8"],
    path: "M13 4H5v16h8M10 12h10M17 9l3 3-3 3",
    header: "#1757b8",
  },
  work: {
    label: "Kaam",
    colours: ["#ffd34d", "#e07b00"],
    path: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
    header: "#c76a00",
  },
  kaamchalu: {
    label: "Kaam Chalu",
    colours: ["#ff9ec7", "#c2185b"],
    path: "M6 4h12v16H6zM9 9l1.5 1.5L13 8M9 15h6M9 12.5h3",
    header: "#b0155a",
  },
  yaar: {
    label: "Yaar",
    colours: ["#ffcf8a", "#e0702a"],
    path: "M8.5 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M15.5 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M3 19c0-3 2.5-6 5.5-6s5.5 3 5.5 6M12 14.5c1-1 2.2-1.5 3.5-1.5 3 0 5.5 3 5.5 6",
    header: "#c25a17",
  },
  rishte: {
    label: "Rishte",
    colours: ["#ffa8c8", "#d6336c"],
    path: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10zM9 11h6",
    header: "#b8285a",
  },
  kahaani: {
    label: "Kahaani",
    colours: ["#a3d9ff", "#2c6bb8"],
    path: "M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z",
    header: "#245a9c",
  },
  diary: {
    label: "Dilli Diary",
    colours: ["#ffe58a", "#b8860b"],
    path: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z",
    header: "#946c08",
  },
  paisa: {
    label: "PhonePaisa",
    colours: ["#b28cff", "#5b2fc2"],
    path: "M7 5h10M7 9h10M8 5c5 0 5 8 0 8h-1l7 7",
    header: "#5b2fc2",
  },
  ghar: {
    label: "Ghar",
    colours: ["#ffb4a2", "#c0392b"],
    path: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-5h4v5",
    header: "#a8322a",
  },
  rasoi: {
    label: "Rasoi",
    colours: ["#ffd27f", "#d1572b"],
    path: "M4 11h16M6 11v6a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3v-6M9 8c0-2 1.5-2 1.5-4M14 8c0-2 1.5-2 1.5-4",
    header: "#b84a22",
  },
  chauka: {
    label: "Chauka",
    colours: ["#8fe388", "#1f7a3a"],
    path: "M5 19l9-9M13 11l4-6 2 2-6 4M7.5 8a2 2 0 1 0 0 .1",
    header: "#1f6b34",
  },
  kaamdhanda: {
    label: "KaamDhanda",
    colours: ["#5fe0c8", "#0c6b60"],
    path: "M5 7h14v12H5zM9 7V5h6v2M8 12l3 3 5-5",
    header: "#0c5a52",
  },
  padhai: {
    label: "Padhai",
    colours: ["#9fb6ff", "#3b4fc4"],
    path: "M4 6l8-3 8 3-8 3zM7 8v5c0 1.5 2.5 3 5 3s5-1.5 5-3V8M20 6v6",
    header: "#3245a8",
  },
  passport: {
    label: "Passport",
    colours: ["#ffd98a", "#8a2f1f"],
    path: "M6 3h12v18H6zM12 8a3 3 0 1 0 0 .1M9 16h6",
    header: "#7a2a1a",
  },
  raat: {
    label: "Raat ki Dilli",
    colours: ["#8a7cff", "#1b1440"],
    path: "M20 14a8 8 0 1 1-9-10 6.5 6.5 0 0 0 9 10z",
    header: "#1b1440",
  },
  ugao: {
    label: "Ugao",
    colours: ["#8ef0a8", "#16834a"],
    path: "M12 21v-8M12 13c0-4 3-6 7-6 0 4-3 6-7 6M12 15c0-3-2.5-5-6-5 0 3 2.5 5 6 5M4 21h16",
    header: "#137a44",
  },
  jugaad: {
    label: "Jugaad",
    colours: ["#ffd27a", "#d9480f"],
    path: "M14.5 4.5a4 4 0 0 0-5 5L4 15l5 5 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z",
    header: "#b83d0c",
  },
  taiyari: {
    label: "Taiyari",
    colours: ["#c6b3ff", "#6a3fb8"],
    path: "M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 15h8M8 18h5",
    header: "#5a33a0",
  },
  maaps: {
    label: "Maaps",
    colours: ["#7ee0c3", "#13806a"],
    path: "M12 21s-7-6.5-7-11.5a7 7 0 0 1 14 0C19 14.5 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
    header: "#13806a",
  },
  zwiggy: {
    label: "Zwiggy",
    colours: ["#ffa05c", "#e2470f"],
    path: "M3 12h18a9 9 0 0 1-18 0zM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4",
    header: "#d1440f",
  },
  ubar: {
    label: "Ubar",
    colours: ["#4b4b5c", "#121218"],
    path: "M3 16v-5l3-5h9l4 5h2v5zM7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M6.5 11h12",
    header: "#121218",
  },
  oldx: {
    label: "OldX",
    colours: ["#7fe3d8", "#0d6e66"],
    path: "M4 9h16v10H4zM8 9V6h8v3M9 13l2 2 4-4",
    header: "#0d6e66",
  },
  gaadi: {
    label: "Gaadi",
    colours: ["#ff9a76", "#b23a12"],
    path: "M5 17a2.5 2.5 0 1 0 0 .1M19 17a2.5 2.5 0 1 0 0 .1M7.5 17h9M9 17l2-6h5l3 6M12 11V7h3",
    header: "#a8340f",
  },
  "rapid-qr": {
    label: "Rapid QR",
    colours: ["#6f8fe8", "#1f3c88"],
    path: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2M14 18h2v2M18 18h2v2",
    header: "#1f3c88",
  },
  zeptoh: {
    label: "Zeptoh",
    colours: ["#c06bff", "#5a14c9"],
    path: "M5 8h14l-1.5 11h-11zM9 8V6a3 3 0 0 1 6 0v2M13 11l-3 4h4l-3 4",
    header: "#5a14c9",
  },
  jhola: {
    label: "Jhola",
    colours: ["#ffd78a", "#c7801e"],
    path: "M6 9h12l-1 11H7zM9 9a3 3 0 0 1 6 0M10 13h4",
    header: "#b06d12",
  },
  "zwiggy-partner": {
    label: "Zwiggy Partner",
    colours: ["#ffb36b", "#b8360a"],
    path: "M5 17a2 2 0 1 0 0 .1M19 17a2 2 0 1 0 0 .1M7 17h8l2-5h-4l-2 3M13 7h4v5M4 10h5",
    header: "#b8360a",
  },
  "zeptoh-rider": {
    label: "Zeptoh Rider",
    colours: ["#a77bff", "#3b0f8c"],
    path: "M5 17a2 2 0 1 0 0 .1M19 17a2 2 0 1 0 0 .1M7 17h8l2-5h-3M14 8h4v4M5 8h6v5H5z",
    header: "#3b0f8c",
  },
  rapidoo: {
    label: "Rapidoo",
    colours: ["#ffe066", "#d89a00"],
    path: "M5 17a2.5 2.5 0 1 0 0 .1M19 17a2.5 2.5 0 1 0 0 .1M7.5 17H14l3-6h-4M10 11l2-4h3",
    header: "#a87400",
  },
  "ubar-driver": {
    label: "Ubar Driver",
    colours: ["#6b6b80", "#0b0b10"],
    path: "M3 16v-5l3-5h9l4 5h2v5zM7 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M10 3h4",
    header: "#0b0b10",
  },
  calendar: {
    label: "Calendar",
    colours: ["#ff7b7b", "#c62828"],
    path: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M12 14h2M8 17h2",
    header: "#b32424",
  },
  settings: {
    label: "Settings",
    colours: ["#b8bdd0", "#5d6177"],
    path: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.2 2.2M16.8 16.8 19 19M5 19l2.2-2.2M16.8 7.2 19 5",
    header: "#4a4e63",
  },
};

/** The status bar's network joke: one bar, always. */
export const CARRIER = "Jeeyo 5G";
/** The battery is always at 14%. Always. */
export const BATTERY = 14;
