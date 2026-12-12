/**
 * Metro announcements, worded like the Delhi Metro's own: Hindi first, then English. The game
 * plays a chime and shows them as a caption; reading them aloud is an opt-in setting.
 */
export type Announcement = { hi: string; en: string };

export type DoorSide = "left" | "right";

function list(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "Agla station … hai. Darwaze baayi taraf khulenge." / "Next station is …. Doors will open on the left." */
export function nextStationAnnouncement(next: { name: string; side: DoorSide; changeFor?: string[] }): Announcement {
  const hiSide = next.side === "left" ? "baayi" : "daayi";
  let hi = `Agla station ${next.name} hai. Darwaze ${hiSide} taraf khulenge.`;
  let en = `Next station is ${next.name}. Doors will open on the ${next.side}.`;
  if (next.changeFor && next.changeFor.length > 0) {
    hi += ` ${list(next.changeFor)} ke liye yahan badlein.`;
    en += ` Change here for ${list(next.changeFor)}.`;
  }
  return { hi, en };
}

/** A train pulling into the platform the Player is standing on. */
export function arrivingAnnouncement(terminus: string): Announcement {
  return {
    hi: `${terminus} ki taraf jaane wali train platform par aa rahi hai. Kripya peeli line ke peeche rahein.`,
    en: `The train towards ${terminus} is arriving. Please stand behind the yellow line.`,
  };
}

/** Both languages on one line, for the caption toast. */
export function caption(a: Announcement): string {
  return `${a.hi} · ${a.en}`;
}

/**
 * Which side the doors open on arriving at a stop. Real platforms differ station to station; the
 * game picks one per stop and direction from the ids, so it is the same every ride.
 */
export function doorSide(stationId: string, heading: "up" | "down"): DoorSide {
  let h = 7;
  for (const ch of `${stationId}:${heading}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 2 === 0 ? "left" : "right";
}

/** The stop after `fromId` going `heading` ("up" runs toward the end of the list), or null. */
export function nextStop(stations: readonly string[], fromId: string, heading: "up" | "down"): string | null {
  const i = stations.indexOf(fromId);
  if (i < 0) return null;
  return stations[heading === "up" ? i + 1 : i - 1] ?? null;
}

/** A line's name as announced: "Blue Line (Vaishali branch)" is just the Blue Line. */
export function spokenLine(name: string): string {
  return name.replace(/\s*\(.*\)\s*$/, "");
}

/** The lines to change to at a stop: its lines that are not the one being ridden, once each. */
export function changeFor(linesHere: readonly { id: string; name: string }[], riding: readonly string[]): string[] {
  const ridingNames = new Set(linesHere.filter((l) => riding.includes(l.id)).map((l) => spokenLine(l.name)));
  const out: string[] = [];
  for (const l of linesHere) {
    const name = spokenLine(l.name);
    if (riding.includes(l.id) || ridingNames.has(name) || out.includes(name)) continue;
    out.push(name);
  }
  return out;
}
