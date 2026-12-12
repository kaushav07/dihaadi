import type { ShareCard } from "../../../shared/passport/card";
import { TILE_PX, TILESET_URL, tileOrigin } from "./art";

/**
 * The "My Dilli Life" card, drawn on the device with a canvas: a pixel-bordered postcard with the
 * Player's name, area, job title, days in Delhi, salary band, places, top stamps and favourite food
 * spot. Nothing is uploaded; the PNG is shared with the Web Share API or downloaded.
 */

export const CARD_W = 1080;
export const CARD_H = 1350;
/** The border's pixel blocks. */
const BLOCK = 24;

const C = {
  bg: "#1a1238",
  panel: "#2f2260",
  ink: "#fff6e0",
  dim: "#c9bfe8",
  gold: "#ffb703",
  pink: "#ff3d81",
  green: "#22b45a",
  blue: "#2f8cff",
  line: "#000000",
};

/** The card's stat boxes: label and value, in order. Only what the card carries is shown. */
export function cardStats(card: ShareCard): { label: string; value: string }[] {
  return [
    { label: "Dilli mein", value: `${card.daysInDelhi} din` },
    { label: "Salary band", value: card.salaryBand },
    { label: "Jagah ghoome", value: String(card.placesVisited) },
    { label: "Passport stamps", value: `${card.stamps}/${card.totalStamps}` },
  ];
}

/** The line under the name: area, and the job title or the job hunt. */
export function cardSubtitle(card: ShareCard): string {
  return `${card.area} · ${card.jobTitle ?? "Naukri ki talaash mein"}`;
}

export function cardFileName(card: ShareCard): string {
  const slug = card.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `my-dilli-life${slug ? `-${slug}` : ""}.png`;
}

/** Splits `text` into lines no wider than `max`, at most `lines` of them (the last one cut with …). */
export function wrapText(measure: (s: string) => number, text: string, max: number, lines = 2): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= max || !line) {
      line = next;
      continue;
    }
    out.push(line);
    line = word;
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  let last = `${kept[lines - 1]}…`;
  while (measure(last) > max && last.length > 2) last = `${last.slice(0, -2)}…`;
  kept[lines - 1] = last;
  return kept;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** A chunky box with a black outline and a hard drop shadow, like the game's panels. */
function pixelBox(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
  ctx.fillStyle = C.line;
  ctx.fillRect(x + 8, y + 8, w, h);
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function font(size: number, display = true): string {
  return display
    ? `${size}px "Lilita One", "Nunito", system-ui, sans-serif`
    : `800 ${size}px "Nunito", system-ui, sans-serif`;
}

/** Draws the card into a new canvas. */
export async function drawShareCard(card: ShareCard): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  await document.fonts?.ready.catch(() => undefined);
  const tiles = await loadImage(TILESET_URL);
  ctx.imageSmoothingEnabled = false;

  // Night-blue ground and a border of gold and pink pixel blocks.
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  for (let i = 0; i * BLOCK < CARD_W; i++) {
    ctx.fillStyle = i % 2 ? C.pink : C.gold;
    ctx.fillRect(i * BLOCK, 0, BLOCK, BLOCK);
    ctx.fillStyle = i % 2 ? C.gold : C.pink;
    ctx.fillRect(i * BLOCK, CARD_H - BLOCK, BLOCK, BLOCK);
  }
  for (let j = 1; (j + 1) * BLOCK < CARD_H; j++) {
    ctx.fillStyle = j % 2 ? C.pink : C.gold;
    ctx.fillRect(0, j * BLOCK, BLOCK, BLOCK);
    ctx.fillStyle = j % 2 ? C.gold : C.pink;
    ctx.fillRect(CARD_W - BLOCK, j * BLOCK, BLOCK, BLOCK);
  }
  // A few pixel stars in the sky.
  ctx.fillStyle = "#3d2f7a";
  for (const [sx, sy] of [
    [120, 90],
    [930, 140],
    [860, 60],
    [200, 210],
    [980, 300],
  ] as const)
    ctx.fillRect(sx, sy, 8, 8);

  const measure = (s: string) => ctx.measureText(s).width;
  const mid = CARD_W / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = C.gold;
  ctx.font = font(84);
  ctx.fillText("MY DILLI LIFE", mid, 150);
  ctx.fillStyle = C.dim;
  ctx.font = font(30, false);
  ctx.fillText("Delhi Passport · Dihaadi", mid, 195);

  // Name and subtitle.
  pixelBox(ctx, 80, 240, CARD_W - 160, 170, C.panel);
  ctx.fillStyle = C.ink;
  ctx.font = font(64);
  ctx.fillText(wrapText(measure, card.name, CARD_W - 220, 1)[0] ?? "", mid, 320);
  ctx.fillStyle = C.dim;
  ctx.font = font(34, false);
  ctx.fillText(wrapText(measure, cardSubtitle(card), CARD_W - 220, 1)[0] ?? "", mid, 375);

  // Four stat boxes.
  const stats = cardStats(card);
  const boxW = (CARD_W - 160 - 40) / 2;
  const colours = [C.gold, C.green, C.blue, C.pink];
  stats.forEach((s, i) => {
    const x = 80 + (i % 2) * (boxW + 40);
    const y = 460 + Math.floor(i / 2) * 190;
    pixelBox(ctx, x, y, boxW, 150, C.panel);
    ctx.fillStyle = colours[i] ?? C.gold;
    ctx.fillRect(x, y, boxW, 12);
    ctx.textAlign = "left";
    ctx.fillStyle = C.dim;
    ctx.font = font(28, false);
    ctx.fillText(s.label, x + 24, y + 58);
    ctx.fillStyle = C.ink;
    ctx.font = font(46);
    ctx.fillText(wrapText(measure, s.value, boxW - 48, 1)[0] ?? "", x + 24, y + 118);
  });

  // Top stamps, as the passport prints them.
  ctx.textAlign = "center";
  ctx.fillStyle = C.gold;
  ctx.font = font(40);
  ctx.fillText("Top stamps", mid, 900);
  const top = card.topStamps.slice(0, 3);
  if (top.length === 0) {
    ctx.fillStyle = C.dim;
    ctx.font = font(30, false);
    ctx.fillText("Pehla stamp jaldi aayega!", mid, 990);
  }
  top.forEach((s, i) => {
    const cx = mid + (i - (top.length - 1) / 2) * 300;
    ctx.fillStyle = C.line;
    ctx.beginPath();
    ctx.arc(cx, 1000, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(cx, 1000, 68, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.pink;
    ctx.lineWidth = 6;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(cx, 1000, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    if (tiles) {
      const o = tileOrigin(s.art);
      ctx.drawImage(tiles, o.x, o.y, TILE_PX, TILE_PX, cx - 40, 960, 80, 80);
    }
    ctx.fillStyle = C.ink;
    ctx.font = font(26, false);
    const lines = wrapText(measure, s.name, 270, 2);
    lines.forEach((l, j) => {
      ctx.fillText(l, cx, 1112 + j * 30);
    });
  });

  // Favourite food spot.
  ctx.fillStyle = C.ink;
  ctx.font = font(30, false);
  const food = `Fav khana: ${card.favouriteFood ?? "abhi dhoondh rahe hain"}`;
  ctx.fillText(wrapText(measure, food, CARD_W - 180, 1)[0] ?? "", mid, 1220);
  ctx.fillStyle = C.dim;
  ctx.font = font(24, false);
  ctx.fillText("Dilli ki naukri, Dilli ka swaad", mid, 1280);
  return canvas;
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}

/**
 * Shares the PNG with the Web Share API where the device can share files, and downloads it
 * otherwise. "cancelled" when the Player closed the share sheet.
 */
export async function shareOrDownload(blob: Blob, filename: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (typeof nav.share === "function" && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: "My Dilli Life", text: "Meri Dilli life, Dihaadi pe!" });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      // Any other failure (no permission, not allowed here): fall back to a download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
