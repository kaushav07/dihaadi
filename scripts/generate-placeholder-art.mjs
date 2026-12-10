// Generates placeholder tiles and the avatar sheet as PNGs (no dependencies).
// Run: node scripts/generate-placeholder-art.mjs
// Real art replaces these files; see docs/art-pipeline.md.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const TILE = 16;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "assets", "placeholder");
const OUTLINE = 0x3b2a20;

class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 4);
  }
  set(x, y, hex) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.px[i] = (hex >> 16) & 255;
    this.px[i + 1] = (hex >> 8) & 255;
    this.px[i + 2] = hex & 255;
    this.px[i + 3] = 255;
  }
  rect(x, y, w, h, hex) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, hex);
  }
  // Filled rect with a 1px outline.
  box(x, y, w, h, fill, line) {
    this.rect(x, y, w, h, line);
    this.rect(x + 1, y + 1, w - 2, h - 2, fill);
  }
  png() {
    const stride = this.w * 4 + 1;
    const raw = Buffer.alloc(stride * this.h);
    for (let y = 0; y < this.h; y++) {
      Buffer.from(this.px.buffer, y * this.w * 4, this.w * 4).copy(raw, y * stride + 1);
    }
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      const body = Buffer.concat([Buffer.from(type), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(body));
      return Buffer.concat([len, body, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

// Tileset: 4 columns x 3 rows. Tile ids (0-based) are listed in docs/art-pipeline.md.
function tileset() {
  const c = new Canvas(TILE * 4, TILE * 3);
  const at = (i) => [(i % 4) * TILE, Math.floor(i / 4) * TILE];
  // 0 floor, 1 floor alt
  for (const [i, fill] of [
    [0, 0xd9b98a],
    [1, 0xcfae7e],
  ]) {
    const [x, y] = at(i);
    c.rect(x, y, TILE, TILE, fill);
    c.rect(x, y + TILE - 1, TILE, 1, 0xb99a6c);
    c.rect(x + TILE - 1, y, 1, TILE, 0xb99a6c);
  }
  // 2 wall
  {
    const [x, y] = at(2);
    c.box(x, y, TILE, TILE, 0x8f6b4f, OUTLINE);
    c.rect(x + 1, y + 1, TILE - 2, 3, 0xa98163);
    c.rect(x + 3, y + 8, 4, 3, 0x7a5a42);
    c.rect(x + 9, y + 5, 4, 3, 0x7a5a42);
  }
  // 3 door
  {
    const [x, y] = at(3);
    c.box(x, y, TILE, TILE, 0xc0392b, OUTLINE);
    c.rect(x + 3, y + 3, TILE - 6, TILE - 3, 0xe05a4a);
    c.rect(x + 10, y + 9, 2, 2, 0xf4d35e);
  }
  // 4 bed head (pillow), 5 bed foot
  {
    const [x, y] = at(4);
    c.box(x, y + 1, TILE, TILE - 2, 0x4f7cc4, OUTLINE);
    c.box(x + 2, y + 3, 6, 10, 0xf4f1de, OUTLINE);
  }
  {
    const [x, y] = at(5);
    c.box(x, y + 1, TILE, TILE - 2, 0x4f7cc4, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 2, 0x6e9be0);
  }
  // 6 desk, 7 desk with laptop
  {
    const [x, y] = at(6);
    c.box(x, y + 1, TILE, TILE - 2, 0xb5793f, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 2, 0xd09a5e);
  }
  {
    const [x, y] = at(7);
    c.box(x, y + 1, TILE, TILE - 2, 0xb5793f, OUTLINE);
    c.box(x + 3, y + 3, 10, 7, 0x2b2d42, OUTLINE);
    c.rect(x + 4, y + 4, 8, 5, 0x57d8f0);
    c.rect(x + 2, y + 11, 12, 2, 0x8d99ae);
  }
  // 8 office carpet
  {
    const [x, y] = at(8);
    c.rect(x, y, TILE, TILE, 0x6c7a89);
    for (let i = 0; i < TILE; i += 4) c.rect(x + i, y + (i % 8), 2, 2, 0x5d6a78);
  }
  // 9 station floor (polished stone with grout lines)
  {
    const [x, y] = at(9);
    c.rect(x, y, TILE, TILE, 0xd6d3cc);
    c.rect(x, y + TILE - 1, TILE, 1, 0xb8b4ab);
    c.rect(x + TILE - 1, y, 1, TILE, 0xb8b4ab);
  }
  // 10 metro track (blocks the avatar)
  {
    const [x, y] = at(10);
    c.rect(x, y, TILE, TILE, 0x4a4e57);
    for (let i = 1; i < TILE; i += 4) c.rect(x + i, y + 2, 2, TILE - 4, 0x7a5a42);
    c.rect(x, y + 4, TILE, 1, 0xc9ccd1);
    c.rect(x, y + 11, TILE, 1, 0xc9ccd1);
  }
  // 11 ticket gate (blocks the avatar)
  {
    const [x, y] = at(11);
    c.rect(x, y, TILE, TILE, 0xd6d3cc);
    c.box(x + 1, y + 2, 5, 12, 0x8d99ae, OUTLINE);
    c.box(x + 10, y + 2, 5, 12, 0x8d99ae, OUTLINE);
    c.rect(x + 2, y + 4, 3, 2, 0x2ecc71);
    c.rect(x + 6, y + 7, 4, 2, 0xe05a4a);
  }
  return c;
}

// Avatar sheet: 3 frames per row; rows are down, left, right, up. Frames are 16x16.
function avatar() {
  const c = new Canvas(TILE * 3, TILE * 4);
  const dirs = ["down", "left", "right", "up"];
  dirs.forEach((dir, row) => {
    for (let f = 0; f < 3; f++) {
      const x = f * TILE;
      const y = row * TILE;
      const step = f === 1 ? -1 : f === 2 ? 1 : 0; // frame 0 is idle
      c.rect(x + 5, y + 12, 2, step > 0 ? 2 : 3, OUTLINE);
      c.rect(x + 9, y + 12, 2, step < 0 ? 2 : 3, OUTLINE);
      c.box(x + 4, y + 6, 8, 7, 0xf4a261, OUTLINE);
      c.box(x + 4, y + 1, 8, 6, 0xf1c9a5, OUTLINE);
      if (dir === "up") c.rect(x + 5, y + 2, 6, 4, 0x2b2d42);
      else c.rect(x + 5, y + 2, 6, 2, 0x2b2d42);
      if (dir === "down") {
        c.set(x + 6, y + 5, OUTLINE);
        c.set(x + 9, y + 5, OUTLINE);
      }
      if (dir === "left") c.set(x + 5, y + 5, OUTLINE);
      if (dir === "right") c.set(x + 10, y + 5, OUTLINE);
    }
  });
  return c;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "tileset.png"), tileset().png());
writeFileSync(join(OUT, "avatar.png"), avatar().png());
console.log("Wrote tileset.png and avatar.png to", OUT);
