// Generates placeholder tiles, the avatar sheet, the NPC sheets and brand emblems as PNGs (no dependencies).
// Run: node scripts/generate-placeholder-art.mjs
// Real art replaces these files; see docs/art-pipeline.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { paintEmblems } from "./placeholder-emblems.mjs";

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

// Cheap fixed noise so speckles look scattered but every run paints the same pixels.
function noise(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Sprinkles pixels of `hex` over `h` rows of a tile, each with probability `chance`.
function speckle(c, x, y, hex, chance, seed, h = TILE) {
  for (let j = 0; j < h; j++) for (let i = 0; i < TILE; i++) if (noise(i, j, seed) < chance) c.set(x + i, y + j, hex);
}

function grass(c, x, y, seed) {
  c.rect(x, y, TILE, TILE, 0x5cc046);
  speckle(c, x, y, 0x4aa83a, 0.12, seed);
  // Short two-pixel blades, lit from the top.
  for (let k = 0; k < 6; k++) {
    const bx = Math.floor(noise(k, 1, seed) * 14) + 1;
    const by = Math.floor(noise(k, 2, seed) * 13) + 2;
    c.set(x + bx, y + by, 0x3d8f31);
    c.set(x + bx, y + by - 1, 0x86de66);
  }
}

function road(c, x, y) {
  c.rect(x, y, TILE, TILE, 0x5d616d);
  speckle(c, x, y, 0x50535e, 0.14, 7);
  speckle(c, x, y, 0x6d717d, 0.08, 8);
}

// Seamless wall face: a light band under the roof, a dark plinth at the bottom.
function wall(c, x, y, base, light, dark) {
  c.rect(x, y, TILE, TILE, base);
  c.rect(x, y, TILE, 2, light);
  speckle(c, x, y + 2, dark, 0.04, 21, 11);
  c.rect(x, y + 13, TILE, 2, dark);
  c.rect(x, y + 15, TILE, 1, OUTLINE);
}

// Vertical stripes with a scalloped lower edge, for shop awnings.
function awning(c, x, y, a, b) {
  for (let i = 0; i < TILE; i++) c.rect(x + i, y + 1, 1, 5, Math.floor(i / 3) % 2 ? b : a);
  c.rect(x, y, TILE, 1, OUTLINE);
  for (let i = 0; i < TILE; i++) {
    const drop = i % 4 === 1 || i % 4 === 2 ? 1 : 0;
    if (drop) c.set(x + i, y + 6, Math.floor(i / 3) % 2 ? b : a);
    c.set(x + i, y + 6 + drop, OUTLINE);
  }
  c.rect(x, y + 1, TILE, 1, 0xffffff);
}

function outdoorTiles(c, at) {
  // 12 road, 13 road with a horizontal centre dash, 14 vertical dash, 15 zebra crossing (for a left-right road)
  for (const i of [12, 13, 14, 15]) road(c, ...at(i));
  {
    const [x, y] = at(13);
    c.rect(x + 3, y + 7, 10, 2, 0xf4f1de);
  }
  {
    const [x, y] = at(14);
    c.rect(x + 7, y + 3, 2, 10, 0xf4f1de);
  }
  {
    // Stripes run along the traffic, so on a left-right road they lie flat.
    const [x, y] = at(15);
    for (let j = 1; j < TILE; j += 5) c.rect(x + 1, y + j, 14, 3, 0xf4f1de);
  }
  // 16 footpath: interlocking pavers in staggered rows, with a kerb on top
  {
    const [x, y] = at(16);
    c.rect(x, y, TILE, TILE, 0xd2b8a0);
    for (let row = 0; row < 4; row++) {
      c.rect(x, y + row * 4 + 3, TILE, 1, 0xae927a);
      const off = row % 2 ? 4 : 0;
      for (let i = off; i < TILE; i += 8) c.rect(x + i, y + row * 4, 1, 3, 0xae927a);
      c.rect(x, y + row * 4, TILE, 1, 0xe2cbb5);
    }
  }
  // 17 plaza: big pale stone slabs with a red inlay
  {
    const [x, y] = at(17);
    c.rect(x, y, TILE, TILE, 0xe8dfcc);
    c.rect(x, y + 15, TILE, 1, 0xc8bca3);
    c.rect(x + 15, y, 1, TILE, 0xc8bca3);
    c.rect(x + 7, y + 7, 2, 2, 0xd0705a);
    c.rect(x, y, TILE, 1, 0xf6efe0);
  }
  // 18 grass, 19 grass with tufts, 20 flowers
  grass(c, ...at(18), 1);
  {
    const [x, y] = at(19);
    grass(c, x, y, 2);
    for (const [tx, ty] of [
      [3, 6],
      [10, 11],
    ]) {
      c.rect(x + tx, y + ty, 1, 3, 0x2f7a27);
      c.rect(x + tx + 2, y + ty, 1, 3, 0x2f7a27);
      c.rect(x + tx + 1, y + ty - 1, 1, 4, 0x3d8f31);
      c.set(x + tx + 1, y + ty - 2, 0x86de66);
    }
  }
  {
    const [x, y] = at(20);
    grass(c, x, y, 3);
    for (const [fx, fy, col] of [
      [3, 3, 0xff4d6d],
      [11, 5, 0xffd23f],
      [6, 10, 0xffffff],
      [12, 12, 0xff4d6d],
      [2, 12, 0xffd23f],
    ]) {
      c.set(x + fx, y + fy - 1, col);
      c.set(x + fx - 1, y + fy, col);
      c.set(x + fx + 1, y + fy, col);
      c.set(x + fx, y + fy + 1, col);
      c.set(x + fx, y + fy, 0xfff1a8);
    }
  }
  // 21 water: an open nala between concrete edges
  {
    const [x, y] = at(21);
    c.rect(x, y, TILE, TILE, 0x3d8fa0);
    for (const [wx, wy] of [
      [2, 5],
      [9, 9],
      [4, 12],
    ])
      c.rect(x + wx, y + wy, 4, 1, 0x7fd0dc);
    c.rect(x, y, TILE, 2, 0xa9a59c);
    c.rect(x, y + 2, TILE, 1, 0x2a6673);
  }
  // 22 tree (overlay): round canopy on a trunk, lit from the top left
  {
    const [x, y] = at(22);
    c.rect(x + 6, y + 10, 4, 6, OUTLINE);
    c.rect(x + 7, y + 10, 2, 5, 0x8b5a33);
    for (let j = 0; j < 12; j++)
      for (let i = 0; i < 16; i++) {
        const d = Math.hypot(i - 7.5, j - 5.5);
        if (d < 7.2) c.set(x + i, y + j, d > 6.2 ? OUTLINE : 0x2f8f3a);
      }
    for (let j = 1; j < 7; j++)
      for (let i = 2; i < 10; i++) if (Math.hypot(i - 5.5, j - 3.5) < 3.2) c.set(x + i, y + j, 0x4fb84a);
    c.set(x + 4, y + 2, 0x8ee070);
    c.set(x + 5, y + 2, 0x8ee070);
    c.rect(x + 9, y + 7, 3, 1, 0x237030);
  }
  // 23 bush (overlay)
  {
    const [x, y] = at(23);
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 14; i++) {
        const d = Math.hypot((i - 6.5) / 1.3, j - 4.5);
        if (d < 5) c.set(x + 1 + i, y + 5 + j, d > 4.2 ? OUTLINE : 0x3aa046);
      }
    c.rect(x + 4, y + 7, 4, 2, 0x63c85a);
    c.set(x + 10, y + 9, 0xff6b8a);
    c.set(x + 6, y + 11, 0xff6b8a);
  }
  // 24 fence (overlay): green iron railing
  {
    const [x, y] = at(24);
    c.rect(x, y + 5, TILE, 2, OUTLINE);
    c.rect(x, y + 11, TILE, 2, OUTLINE);
    c.rect(x, y + 5, TILE, 1, 0x3f8f5a);
    c.rect(x, y + 11, TILE, 1, 0x3f8f5a);
    for (let i = 1; i < TILE; i += 5) {
      c.rect(x + i, y + 3, 2, 12, OUTLINE);
      c.set(x + i, y + 3, 0x5fbf7a);
      c.rect(x + i, y + 4, 1, 10, 0x3f8f5a);
    }
  }
  // 25-27 walls: cream, pink, sky blue
  wall(c, ...at(25), 0xf2d89b, 0xfbebc4, 0xd1b170);
  wall(c, ...at(26), 0xf4a6b8, 0xfcc9d5, 0xd07a90);
  wall(c, ...at(27), 0x8ec9e8, 0xbfe3f5, 0x5e9fc4);
  // 28 roof: red clay tiles in scalloped rows
  {
    const [x, y] = at(28);
    c.rect(x, y, TILE, TILE, 0xe0603f);
    for (let row = 0; row < 4; row++) {
      const yy = y + row * 4 + 3;
      c.rect(x, yy, TILE, 1, 0x9e3a24);
      for (let i = (row % 2) * 2; i < TILE; i += 4) c.set(x + i, yy - 1, 0xb8462c);
      c.rect(x, y + row * 4, TILE, 1, 0xf28a63);
    }
  }
  // 29 roof: flat concrete terrace (most of Delhi)
  {
    const [x, y] = at(29);
    c.rect(x, y, TILE, TILE, 0xc4bfb4);
    speckle(c, x, y, 0xaea99d, 0.1, 29);
    speckle(c, x, y, 0xd8d3c8, 0.06, 30);
    c.rect(x, y + 15, TILE, 1, 0xa39e92);
  }
  // 30 roof: green corrugated sheet
  {
    const [x, y] = at(30);
    c.rect(x, y, TILE, TILE, 0x41a86a);
    for (let i = 0; i < TILE; i += 4) {
      c.rect(x + i, y, 1, TILE, 0x2d7a4b);
      c.rect(x + i + 1, y, 1, TILE, 0x6cc98f);
    }
  }
  // 31 water tank (overlay): the black plastic tank on every terrace
  {
    const [x, y] = at(31);
    c.box(x + 3, y + 3, 10, 11, 0x2b2b30, OUTLINE);
    c.rect(x + 4, y + 4, 8, 2, 0x55555e);
    c.rect(x + 5, y + 7, 1, 6, 0x45454d);
    c.rect(x + 4, y + 2, 8, 1, OUTLINE);
    c.rect(x + 6, y + 1, 4, 2, 0x2b2b30);
  }
  // 32 house door (overlay): wooden double door
  {
    const [x, y] = at(32);
    c.box(x + 2, y + 2, 12, 14, 0x8b4a2b, OUTLINE);
    c.rect(x + 3, y + 3, 10, 1, 0xb5683f);
    c.rect(x + 8, y + 3, 1, 12, 0x5e2f1a);
    c.rect(x + 4, y + 5, 3, 4, 0x6e3820);
    c.rect(x + 9, y + 5, 3, 4, 0x6e3820);
    c.set(x + 7, y + 10, 0xffd23f);
    c.set(x + 9, y + 10, 0xffd23f);
  }
  // 33 window (overlay): glass behind a grill, with a sill
  {
    const [x, y] = at(33);
    c.box(x + 3, y + 3, 10, 9, 0x7fd3f0, OUTLINE);
    c.rect(x + 4, y + 4, 3, 2, 0xd6f4ff);
    for (let i = 5; i < 12; i += 2) c.rect(x + i, y + 4, 1, 7, 0x3a4a5a);
    c.rect(x + 2, y + 12, 12, 2, 0xf4f1de);
    c.rect(x + 2, y + 14, 12, 1, OUTLINE);
  }
  // 34 chai tapri awning (overlay): orange stripes, counter with glasses and a kettle
  {
    const [x, y] = at(34);
    awning(c, x, y, 0xff8c1a, 0xfff1cf);
    c.box(x, y + 10, TILE, 6, 0xb5793f, OUTLINE);
    c.rect(x + 1, y + 11, 14, 1, 0xd09a5e);
    for (const gx of [2, 5, 8]) {
      c.rect(x + gx, y + 8, 2, 3, 0xf4f1de);
      c.set(x + gx, y + 9, 0xc77d3a);
      c.set(x + gx + 1, y + 9, 0xc77d3a);
    }
    c.box(x + 11, y + 7, 4, 4, 0x8d99ae, OUTLINE);
  }
  // 35 kirana awning (overlay): green and yellow stripes, shelves of packets
  {
    const [x, y] = at(35);
    awning(c, x, y, 0x22b45a, 0xffd23f);
    c.box(x, y + 8, TILE, 8, 0x8b5a33, OUTLINE);
    const packets = [0xff4d6d, 0x2f8cff, 0xffd23f, 0xf4f1de, 0x22b45a, 0xff8c1a, 0x9b5de5];
    for (let i = 0; i < 7; i++) {
      c.rect(x + 1 + i * 2, y + 9, 2, 3, packets[i]);
      c.rect(x + 1 + i * 2, y + 13, 2, 2, packets[(i + 3) % 7]);
    }
    c.rect(x + 1, y + 12, 14, 1, 0x5e3a1f);
  }
  // 36 cafe awning (overlay): brown and cream stripes, a menu board
  {
    const [x, y] = at(36);
    awning(c, x, y, 0x7a4b2a, 0xfff1cf);
    c.box(x + 4, y + 8, 8, 7, 0x2b2d42, OUTLINE);
    c.rect(x + 5, y + 10, 5, 1, 0xf4f1de);
    c.rect(x + 5, y + 12, 4, 1, 0xf4f1de);
  }
  // 37 signboard (overlay): a board on a post
  {
    const [x, y] = at(37);
    c.rect(x + 7, y + 9, 2, 7, OUTLINE);
    c.set(x + 7, y + 10, 0x8b5a33);
    c.box(x + 1, y + 1, 14, 9, 0xfff1cf, OUTLINE);
    c.rect(x + 3, y + 3, 10, 1, 0xc0392b);
    c.rect(x + 3, y + 5, 7, 1, 0x3b2a20);
    c.rect(x + 3, y + 7, 9, 1, 0x3b2a20);
  }
  // 38 glass curtain wall, 39 teal glass with a spandrel band
  for (const [i, glass, light, frame] of [
    [38, 0x5fa8d3, 0xa8dcf5, 0x2f5f86],
    [39, 0x4fb3a9, 0x9fe3da, 0x2b6e68],
  ]) {
    const [x, y] = at(i);
    c.rect(x, y, TILE, TILE, glass);
    c.rect(x, y, 1, TILE, frame);
    c.rect(x + 8, y, 1, TILE, frame);
    c.rect(x, y + 7, TILE, 2, frame);
    c.rect(x, y + 15, TILE, 1, frame);
    for (let k = 0; k < 4; k++) {
      c.set(x + 2 + k, y + 5 - k, light);
      c.set(x + 10 + k, y + 13 - k, light);
    }
    if (i === 39) c.rect(x, y + 7, TILE, 2, 0xd6d3cc);
  }
  // 40 glass door (overlay): sliding doors in a steel frame
  {
    const [x, y] = at(40);
    c.box(x + 1, y + 1, 14, 15, 0x8d99ae, OUTLINE);
    c.rect(x + 2, y + 3, 5, 12, 0xbfe8f7);
    c.rect(x + 9, y + 3, 5, 12, 0xbfe8f7);
    c.rect(x + 3, y + 4, 1, 4, 0xffffff);
    c.rect(x + 10, y + 4, 1, 4, 0xffffff);
    c.rect(x + 6, y + 9, 1, 2, OUTLINE);
    c.rect(x + 9, y + 9, 1, 2, OUTLINE);
    c.rect(x + 2, y + 2, 12, 1, 0x2ecc71);
  }
  // 41 metro station wall: concrete with a red band
  {
    const [x, y] = at(41);
    c.rect(x, y, TILE, TILE, 0xdcd7ca);
    c.rect(x, y + 4, TILE, 3, 0xd63a3a);
    c.rect(x, y + 4, TILE, 1, 0xf26060);
    c.rect(x + 15, y + 8, 1, 7, 0xb9b4a6);
    c.rect(x, y + 14, TILE, 1, 0xa9a496);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 42 metro sign (overlay): a red square with a white M
  {
    const [x, y] = at(42);
    c.box(x + 2, y + 1, 12, 12, 0xd63a3a, OUTLINE);
    c.rect(x + 3, y + 2, 10, 1, 0xf26060);
    c.rect(x + 4, y + 4, 2, 7, 0xffffff);
    c.rect(x + 10, y + 4, 2, 7, 0xffffff);
    c.rect(x + 6, y + 5, 1, 2, 0xffffff);
    c.rect(x + 9, y + 5, 1, 2, 0xffffff);
    c.rect(x + 7, y + 6, 2, 2, 0xffffff);
    c.rect(x + 7, y + 13, 2, 3, OUTLINE);
  }
  // 43 lamp post (overlay)
  {
    const [x, y] = at(43);
    c.rect(x + 7, y + 4, 2, 11, 0x3a3f4a);
    c.set(x + 7, y + 5, 0x6a7080);
    c.rect(x + 5, y + 14, 6, 2, OUTLINE);
    c.box(x + 5, y, 6, 5, 0xffe08a, OUTLINE);
    c.rect(x + 6, y + 1, 2, 1, 0xfffbe0);
  }
  // 44 bench (overlay): wooden slats on iron legs
  {
    const [x, y] = at(44);
    c.box(x + 1, y + 4, 14, 5, 0xc98a4b, OUTLINE);
    c.rect(x + 2, y + 6, 12, 1, 0x8b5a33);
    c.box(x + 1, y + 9, 14, 3, 0xb5793f, OUTLINE);
    c.rect(x + 2, y + 12, 2, 3, OUTLINE);
    c.rect(x + 12, y + 12, 2, 3, OUTLINE);
  }
  // 45-46 parked auto-rickshaw, facing left, two tiles wide (45 front, 46 back)
  {
    const [x, y] = at(45);
    // Yellow canopy
    c.box(x + 6, y + 1, 24, 6, 0xffd23f, OUTLINE);
    c.rect(x + 7, y + 2, 22, 1, 0xffe98a);
    // Green body with an open passenger side
    c.box(x + 2, y + 6, 28, 7, 0x2e9e4a, OUTLINE);
    c.rect(x + 3, y + 7, 26, 1, 0x5fcf74);
    c.box(x + 2, y + 3, 6, 5, 0x9fe3f5, OUTLINE);
    c.rect(x + 16, y + 7, 9, 5, 0x1e5c2e);
    c.rect(x + 18, y + 8, 5, 2, 0x8b4a2b);
    // Wheels and a headlight
    for (const wx of [4, 24]) {
      c.box(x + wx, y + 11, 5, 5, 0x2b2b30, OUTLINE);
      c.set(x + wx + 2, y + 13, 0x8d99ae);
    }
    c.set(x + 2, y + 9, 0xfff1a8);
  }
  // 47 food court table (overlay): umbrella over a table and two stools
  {
    const [x, y] = at(47);
    c.rect(x + 7, y + 6, 2, 6, OUTLINE);
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 16; i++) {
        const d = Math.hypot((i - 7.5) / 1.1, j - 5);
        if (d < 7 && j <= 5)
          c.set(x + i, y + j, d > 6 || j === 5 ? OUTLINE : Math.floor(i / 3) % 2 ? 0xff4d6d : 0xfff1cf);
      }
    c.box(x + 3, y + 10, 10, 4, 0xf4f1de, OUTLINE);
    c.box(x, y + 12, 3, 4, 0x2f8cff, OUTLINE);
    c.box(x + 13, y + 12, 3, 4, 0x2f8cff, OUTLINE);
  }
  // 48 office tower roof: dark membrane in big panels (AC units go on as water-tank-style overlays)
  {
    const [x, y] = at(48);
    c.rect(x, y, TILE, TILE, 0x6b7385);
    speckle(c, x, y, 0x626a7b, 0.08, 48);
    c.rect(x, y + 15, TILE, 1, 0x5a6172);
    c.rect(x + 15, y, 1, TILE, 0x5a6172);
  }
  // 49 station roof: white canopy ribs
  {
    const [x, y] = at(49);
    c.rect(x, y, TILE, TILE, 0xf2f0e8);
    for (let i = 0; i < TILE; i += 4) c.rect(x + i, y, 1, TILE, 0xcfccc0);
    c.rect(x, y, TILE, 1, 0xffffff);
  }
  // 50 boundary wall: brick with a plastered cap
  {
    const [x, y] = at(50);
    c.rect(x, y, TILE, TILE, 0xb5523b);
    for (let row = 0; row < 3; row++) {
      const yy = y + 5 + row * 4;
      c.rect(x, yy, TILE, 1, 0x7e3524);
      for (let i = (row % 2) * 4; i < TILE; i += 8) c.rect(x + i, yy - 3, 1, 3, 0x7e3524);
    }
    c.rect(x, y, TILE, 2, 0xe8e2d4);
    c.rect(x, y + 2, TILE, 1, OUTLINE);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 51 road with a pothole
  {
    const [x, y] = at(51);
    road(c, x, y);
    for (let j = 0; j < 6; j++)
      for (let i = 0; i < 9; i++) {
        const d = Math.hypot((i - 4) / 1.5, j - 2.5);
        if (d < 2.8) c.set(x + 4 + i, y + 6 + j, d > 2 ? 0x3a3c44 : 0x2a6673);
      }
  }
}

// A wooden or tiled floor tile: base colour, lighter top edge, grout or plank lines.
function planks(c, x, y, base, line, light) {
  c.rect(x, y, TILE, TILE, base);
  for (let row = 0; row < 4; row++) {
    c.rect(x, y + row * 4 + 3, TILE, 1, line);
    c.rect(x, y + row * 4, TILE, 1, light);
    const off = (row * 5) % 16;
    c.rect(x + off, y + row * 4, 1, 3, line);
  }
}

function outletTiles(c, at) {
  // 52 shop window (overlay on a wall): a display window with goods behind glass
  {
    const [x, y] = at(52);
    c.box(x + 1, y + 2, 14, 12, 0xbfe8f7, OUTLINE);
    c.rect(x + 2, y + 3, 12, 1, 0xffffff);
    for (const [gx, col] of [
      [3, 0xff4d6d],
      [7, 0xffd23f],
      [10, 0x2f8cff],
    ])
      c.rect(x + gx, y + 9, 2, 4, col);
    c.rect(x + 2, y + 13, 12, 1, 0x8d99ae);
    c.set(x + 4, y + 5, 0xffffff);
    c.set(x + 5, y + 4, 0xffffff);
  }
  // 53 shop door (overlay): glass door in a dark frame with a push bar
  {
    const [x, y] = at(53);
    c.box(x + 2, y + 1, 12, 15, 0x3a3f4a, OUTLINE);
    c.rect(x + 3, y + 2, 10, 13, 0xa8dcf5);
    c.rect(x + 4, y + 3, 1, 5, 0xffffff);
    c.rect(x + 4, y + 9, 8, 1, 0xc9ccd1);
    c.rect(x + 7, y + 2, 1, 13, 0x3a3f4a);
  }
  // 54-57 awnings (overlay): red, green, blue and yellow stripes over a shopfront
  for (const [i, a, b] of [
    [54, 0xd63a3a, 0xfff1cf],
    [55, 0x1f9d55, 0xfff1cf],
    [56, 0x2f6fd6, 0xfff1cf],
    [57, 0xf2a900, 0x7a3e1d],
  ]) {
    const [x, y] = at(i);
    awning(c, x, y, a, b);
  }
  // 58 hotel wall: pale stone with tall lit windows
  {
    const [x, y] = at(58);
    c.rect(x, y, TILE, TILE, 0xeadfc8);
    c.rect(x, y, TILE, 1, 0xf7f0e0);
    c.box(x + 3, y + 2, 4, 11, 0xffe9a8, 0x8a6d3b);
    c.box(x + 9, y + 2, 4, 11, 0xffe9a8, 0x8a6d3b);
    c.rect(x + 4, y + 3, 1, 4, 0xfff7d6);
    c.rect(x + 10, y + 3, 1, 4, 0xfff7d6);
    c.rect(x, y + 14, TILE, 1, 0xc8b998);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 59 hotel entrance (overlay): revolving glass door under a gold canopy
  {
    const [x, y] = at(59);
    c.box(x, y, TILE, 4, 0xd4af37, OUTLINE);
    c.rect(x + 1, y + 1, 14, 1, 0xf2d675);
    c.box(x + 2, y + 4, 12, 12, 0x2b2d42, OUTLINE);
    c.rect(x + 3, y + 5, 10, 11, 0xbfe8f7);
    c.rect(x + 7, y + 5, 2, 11, 0xd4af37);
    c.rect(x + 4, y + 6, 1, 4, 0xffffff);
  }
  // 60 mall wall: big glass panels between steel fins
  {
    const [x, y] = at(60);
    c.rect(x, y, TILE, TILE, 0x9fc9e0);
    c.rect(x, y, 2, TILE, 0xc9ccd1);
    c.rect(x + 8, y, 2, TILE, 0xc9ccd1);
    c.rect(x, y + 5, TILE, 1, 0x7f8c9a);
    for (let k = 0; k < 4; k++) c.set(x + 3 + k, y + 13 - k, 0xe4f4fb);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 61 cinema wall: deep red panels with a dark plinth
  {
    const [x, y] = at(61);
    c.rect(x, y, TILE, TILE, 0x7a1424);
    c.rect(x, y, TILE, 1, 0xa52a3f);
    for (let i = 0; i < TILE; i += 4) c.rect(x + i, y + 2, 1, 11, 0x5e0f1c);
    c.rect(x, y + 13, TILE, 2, 0x2b1a1a);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 62 marquee (overlay): a row of bulbs on a black band
  {
    const [x, y] = at(62);
    c.box(x, y + 4, TILE, 7, 0x1a1a1a, OUTLINE);
    for (let i = 1; i < TILE; i += 3) {
      c.set(x + i, y + 5, 0xffe08a);
      c.set(x + i + 1, y + 9, 0xffe08a);
    }
    c.rect(x + 3, y + 7, 10, 1, 0xf4f1de);
  }
  // 63 plant pot (overlay): a leafy plant in a terracotta pot, indoors or out
  {
    const [x, y] = at(63);
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 12; i++) {
        const d = Math.hypot(i - 5.5, (j - 4.5) * 1.2);
        if (d < 5.5) c.set(x + 2 + i, y + 1 + j, d > 4.6 ? 0x1f5e2a : noise(i, j, 63) < 0.3 ? 0x5fcf74 : 0x2e9e4a);
      }
    c.box(x + 4, y + 10, 8, 6, 0xc8643b, OUTLINE);
    c.rect(x + 5, y + 11, 6, 1, 0xe08a5e);
  }
}

function interiorTiles(c, at) {
  // 64 wooden floor, 65 checker tiles, 66 red carpet, 67 marble
  planks(c, ...at(64), 0xc08a55, 0x9a6a3d, 0xd09e6a);
  {
    const [x, y] = at(65);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) c.rect(x + i * 8, y + j * 8, 8, 8, (i + j) % 2 ? 0x2b2d42 : 0xf4f1de);
  }
  {
    const [x, y] = at(66);
    c.rect(x, y, TILE, TILE, 0x9b2335);
    speckle(c, x, y, 0x84192a, 0.18, 66);
    for (let i = 0; i < TILE; i += 8) c.rect(x + i + 3, y + 3 + (i % 16) / 2, 2, 2, 0xd4af37);
  }
  {
    const [x, y] = at(67);
    c.rect(x, y, TILE, TILE, 0xf1ede6);
    for (let k = 0; k < 10; k++) c.set(x + 2 + k, y + 3 + Math.floor(k / 2), 0xd6cfc2);
    for (let k = 0; k < 6; k++) c.set(x + 9 + k, y + 11 - Math.floor(k / 3), 0xd6cfc2);
    c.rect(x, y + 15, TILE, 1, 0xd8d2c6);
    c.rect(x + 15, y, 1, TILE, 0xd8d2c6);
  }
  // 68 interior wall: plaster with a skirting board
  {
    const [x, y] = at(68);
    c.rect(x, y, TILE, TILE, 0xe9dcc4);
    c.rect(x, y, TILE, 2, 0xf6efe0);
    speckle(c, x, y + 2, 0xdccdb0, 0.05, 68, 10);
    c.rect(x, y + 12, TILE, 3, 0x8b5a33);
    c.rect(x, y + 12, TILE, 1, 0xa9744a);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 69 service counter (overlay): wooden counter with a light top
  {
    const [x, y] = at(69);
    c.box(x, y + 4, TILE, 12, 0x8b5a33, OUTLINE);
    c.rect(x, y + 4, TILE, 3, 0xe8dfcc);
    c.rect(x, y + 7, TILE, 1, OUTLINE);
    c.rect(x + 2, y + 10, 12, 1, 0x6d4426);
  }
  // 70 coffee machine on a counter (overlay)
  {
    const [x, y] = at(70);
    c.box(x, y + 8, TILE, 8, 0x8b5a33, OUTLINE);
    c.rect(x, y + 8, TILE, 2, 0xe8dfcc);
    c.box(x + 2, y, 12, 9, 0xb0b6c0, OUTLINE);
    c.rect(x + 3, y + 1, 10, 2, 0xd6dbe2);
    c.rect(x + 5, y + 4, 2, 3, OUTLINE);
    c.rect(x + 9, y + 4, 2, 3, OUTLINE);
    c.set(x + 12, y + 2, 0xff4d6d);
  }
  // 71 kitchen fryer (overlay): steel with bubbling oil
  {
    const [x, y] = at(71);
    c.box(x, y + 2, TILE, 14, 0xb0b6c0, OUTLINE);
    c.box(x + 2, y + 4, 12, 6, 0xd9a23a, OUTLINE);
    for (const [bx, by] of [
      [4, 6],
      [8, 5],
      [11, 7],
    ])
      c.set(x + bx, y + by, 0xffe08a);
    c.rect(x + 2, y + 12, 12, 1, 0x7f8c9a);
  }
  // 72 menu board (overlay, on a wall): dark board with lines and a price column
  {
    const [x, y] = at(72);
    c.box(x + 1, y + 1, 14, 11, 0x2b2d42, OUTLINE);
    for (let j = 3; j < 11; j += 2) {
      c.rect(x + 3, y + j, 6, 1, 0xf4f1de);
      c.rect(x + 11, y + j, 2, 1, 0xffd23f);
    }
  }
  // 73 table (overlay): square table with a cup
  {
    const [x, y] = at(73);
    c.box(x + 2, y + 3, 12, 9, 0xc98a4b, OUTLINE);
    c.rect(x + 3, y + 4, 10, 1, 0xe0a86a);
    c.rect(x + 3, y + 12, 2, 3, OUTLINE);
    c.rect(x + 11, y + 12, 2, 3, OUTLINE);
    c.box(x + 6, y + 5, 3, 3, 0xffffff, OUTLINE);
  }
  // 74 chair (overlay)
  {
    const [x, y] = at(74);
    c.box(x + 4, y + 2, 8, 7, 0x7a4b2a, OUTLINE);
    c.box(x + 4, y + 8, 8, 4, 0xa9744a, OUTLINE);
    c.rect(x + 4, y + 12, 2, 3, OUTLINE);
    c.rect(x + 10, y + 12, 2, 3, OUTLINE);
  }
  // 75 sofa (overlay): plump teal sofa
  {
    const [x, y] = at(75);
    c.box(x, y + 3, TILE, 9, 0x2a9d8f, OUTLINE);
    c.box(x + 2, y + 7, 12, 6, 0x48c1b2, OUTLINE);
    c.rect(x + 7, y + 8, 1, 4, 0x2a9d8f);
    c.rect(x + 1, y + 13, 2, 2, OUTLINE);
    c.rect(x + 13, y + 13, 2, 2, OUTLINE);
  }
  // 76 bookshelf (overlay): shelves of coloured spines
  {
    const [x, y] = at(76);
    c.box(x, y, TILE, TILE, 0x6d4426, OUTLINE);
    const spines = [0xd63a3a, 0x2f8cff, 0xffd23f, 0x22b45a, 0xf4f1de, 0x9b5de5, 0xff8c1a];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 6; i++) c.rect(x + 2 + i * 2, y + 1 + row * 5, 2, 4, spines[(i + row * 3) % 7]);
      c.rect(x + 1, y + 5 + row * 5, 14, 1, 0x4a2d18);
    }
  }
  // 77 display case (overlay): glass counter of sweets
  {
    const [x, y] = at(77);
    c.box(x, y + 3, TILE, 13, 0xc9ccd1, OUTLINE);
    c.rect(x + 1, y + 4, 14, 6, 0xd6f4ff);
    const sweets = [0xffd23f, 0xff8c1a, 0xf4f1de, 0xe84a8a, 0x7a4b2a];
    for (let i = 0; i < 6; i++) c.rect(x + 2 + i * 2, y + 7, 2, 2, sweets[i % 5]);
    c.rect(x + 2, y + 5, 3, 1, 0xffffff);
    c.rect(x + 1, y + 11, 14, 4, 0x8b5a33);
  }
  // 78 reception desk (overlay): marble top, dark wood front, a bell
  {
    const [x, y] = at(78);
    c.box(x, y + 5, TILE, 11, 0x3b2a20, OUTLINE);
    c.rect(x, y + 5, TILE, 3, 0xf1ede6);
    c.rect(x, y + 8, TILE, 1, 0xd4af37);
    c.rect(x + 6, y + 3, 4, 2, 0xd4af37);
    c.set(x + 7, y + 2, 0xd4af37);
  }
  // 79 bar counter (overlay): dark polished wood with a brass rail
  {
    const [x, y] = at(79);
    c.box(x, y + 4, TILE, 12, 0x3b1f14, OUTLINE);
    c.rect(x, y + 4, TILE, 2, 0x7a4b2a);
    c.rect(x, y + 12, TILE, 1, 0xd4af37);
    c.rect(x + 3, y + 1, 2, 4, 0x22b45a);
    c.rect(x + 10, y + 2, 3, 3, 0xffe08a);
  }
  // 80 bar stool (overlay)
  {
    const [x, y] = at(80);
    c.box(x + 4, y + 4, 8, 4, 0xd63a3a, OUTLINE);
    c.rect(x + 7, y + 8, 2, 6, 0x8d99ae);
    c.rect(x + 5, y + 14, 6, 1, OUTLINE);
  }
  // 81 rug (floor): patterned red and gold
  {
    const [x, y] = at(81);
    c.rect(x, y, TILE, TILE, 0xb23a48);
    c.rect(x + 1, y + 1, 14, 14, 0xd4af37);
    c.rect(x + 2, y + 2, 12, 12, 0xb23a48);
    c.rect(x + 6, y + 5, 4, 6, 0x2b4a7a);
    c.rect(x + 5, y + 7, 6, 2, 0x2b4a7a);
  }
  // 82 cinema screen (wall): glowing white screen with a dark frame
  {
    const [x, y] = at(82);
    c.rect(x, y, TILE, TILE, 0x1a1a1a);
    c.rect(x, y + 2, TILE, 11, 0xeaf4ff);
    c.rect(x, y + 2, TILE, 1, 0xffffff);
    speckle(c, x, y + 4, 0xcfe0f2, 0.08, 82, 8);
  }
  // 83 cinema seats (overlay): a row of red seats
  {
    const [x, y] = at(83);
    for (const sx of [0, 8]) {
      c.box(x + sx, y + 3, 8, 8, 0xc0392b, OUTLINE);
      c.box(x + sx + 1, y + 9, 6, 5, 0x9b2335, OUTLINE);
    }
  }
  // 84 cubicle partition (overlay): grey-blue fabric panel
  {
    const [x, y] = at(84);
    c.box(x, y + 2, TILE, 12, 0x5b7fa6, OUTLINE);
    c.rect(x + 1, y + 3, 14, 1, 0x86a6c9);
    speckle(c, x + 1, y + 5, 0x4d6d90, 0.1, 84, 7);
  }
  // 85 desk pod with a monitor (overlay)
  {
    const [x, y] = at(85);
    c.box(x, y + 6, TILE, 10, 0xf4f1de, OUTLINE);
    c.rect(x + 1, y + 7, 14, 1, 0xffffff);
    c.box(x + 3, y, 10, 7, 0x2b2d42, OUTLINE);
    c.rect(x + 4, y + 1, 8, 4, 0x57d8f0);
    c.rect(x + 7, y + 6, 2, 2, 0x2b2d42);
    c.rect(x + 4, y + 10, 8, 2, 0x8d99ae);
  }
  // 86 glass meeting-room wall (blocks)
  {
    const [x, y] = at(86);
    c.rect(x, y, TILE, TILE, 0xcde9f5);
    c.rect(x, y, 1, TILE, 0x7f8c9a);
    c.rect(x + 15, y, 1, TILE, 0x7f8c9a);
    c.rect(x, y + 7, TILE, 2, 0xe7f5fb);
    for (let k = 0; k < 5; k++) c.set(x + 3 + k, y + 5 - k, 0xffffff);
    c.rect(x, y + 15, TILE, 1, 0x7f8c9a);
  }
  // 87 whiteboard (overlay, on a wall)
  {
    const [x, y] = at(87);
    c.box(x + 1, y + 1, 14, 11, 0xffffff, 0x8d99ae);
    c.rect(x + 3, y + 3, 7, 1, 0x2f8cff);
    c.rect(x + 3, y + 5, 9, 1, 0xd63a3a);
    c.rect(x + 3, y + 7, 5, 1, 0x22b45a);
    c.rect(x + 2, y + 12, 12, 1, 0x8d99ae);
  }
  // 88 bean bag (overlay)
  {
    const [x, y] = at(88);
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 14; i++) {
        const d = Math.hypot((i - 6.5) / 1.2, j - 5);
        if (d < 5.5) c.set(x + 1 + i, y + 5 + j, d > 4.6 ? OUTLINE : j < 4 ? 0xffd23f : 0xf2a900);
      }
  }
  // 89 ping-pong table (overlay)
  {
    const [x, y] = at(89);
    c.box(x, y + 3, TILE, 10, 0x1f7a4d, OUTLINE);
    c.rect(x + 7, y + 3, 2, 10, 0xf4f1de);
    c.rect(x + 1, y + 8, 14, 1, 0xf4f1de);
    c.rect(x + 1, y + 13, 2, 3, OUTLINE);
    c.rect(x + 13, y + 13, 2, 3, OUTLINE);
    c.set(x + 4, y + 5, 0xff8c1a);
  }
  // 90 pantry counter (overlay): kettle, microwave and mugs
  {
    const [x, y] = at(90);
    c.box(x, y + 7, TILE, 9, 0xe8dfcc, OUTLINE);
    c.box(x + 1, y + 1, 8, 7, 0x3a3f4a, OUTLINE);
    c.rect(x + 2, y + 2, 5, 4, 0x2b2d42);
    c.box(x + 10, y + 3, 5, 5, 0xd63a3a, OUTLINE);
    c.rect(x + 2, y + 11, 12, 1, 0xc9bfa8);
  }
  // 91 server rack (overlay): black cabinet with blinking lights
  {
    const [x, y] = at(91);
    c.box(x + 2, y, 12, TILE, 0x1f2228, OUTLINE);
    for (let j = 2; j < 14; j += 3) {
      c.rect(x + 3, y + j, 10, 2, 0x3a3f4a);
      c.set(x + 4, y + j, j % 2 ? 0x2ecc71 : 0xffd23f);
      c.set(x + 6, y + j, 0x2f8cff);
    }
  }
  // 92 cardboard boxes (overlay)
  {
    const [x, y] = at(92);
    c.box(x + 1, y + 7, 8, 8, 0xc8955a, OUTLINE);
    c.box(x + 8, y + 9, 7, 6, 0xb5803f, OUTLINE);
    c.box(x + 3, y + 1, 8, 7, 0xd6a56a, OUTLINE);
    c.rect(x + 4, y + 4, 6, 1, 0xf4f1de);
    c.rect(x + 2, y + 10, 6, 1, 0x8b5a33);
  }
  // 93 storage shelf (overlay): metal rack with goods and files
  {
    const [x, y] = at(93);
    c.rect(x + 1, y, 2, TILE, 0x7f8c9a);
    c.rect(x + 13, y, 2, TILE, 0x7f8c9a);
    const goods = [0xff4d6d, 0x2f8cff, 0xffd23f, 0x22b45a, 0xc8955a];
    for (let row = 0; row < 3; row++) {
      c.rect(x + 1, y + 4 + row * 5, 14, 1, 0x5d6a78);
      for (let i = 0; i < 4; i++) c.rect(x + 3 + i * 3, y + 1 + row * 5, 2, 3, goods[(i + row * 2) % 5]);
    }
  }
  // 94 lift doors (overlay, on a wall)
  {
    const [x, y] = at(94);
    c.box(x + 1, y + 1, 14, 15, 0xb0b6c0, OUTLINE);
    c.rect(x + 2, y + 3, 6, 13, 0xd6dbe2);
    c.rect(x + 8, y + 3, 6, 13, 0xc9ccd1);
    c.rect(x + 7, y + 3, 1, 13, OUTLINE);
    c.rect(x + 6, y + 1, 4, 2, 0x2ecc71);
  }
  // 95 escalator (blocks): steps with a rubber handrail
  {
    const [x, y] = at(95);
    c.rect(x, y, TILE, TILE, 0x8d99ae);
    for (let j = 1; j < TILE; j += 3) c.rect(x + 3, y + j, 10, 2, 0x5d6a78);
    c.rect(x, y, 3, TILE, 0x2b2d42);
    c.rect(x + 13, y, 3, TILE, 0x2b2d42);
    c.rect(x + 1, y, 1, TILE, 0x57d8f0);
    c.rect(x + 14, y, 1, TILE, 0x57d8f0);
  }
  // 96 tandoor (overlay): clay oven glowing at the mouth
  {
    const [x, y] = at(96);
    for (let j = 0; j < 13; j++)
      for (let i = 0; i < 14; i++) {
        const d = Math.hypot((i - 6.5) / 1.1, (j - 7) / 1.2);
        if (d < 6) c.set(x + 1 + i, y + 2 + j, d > 5.2 ? OUTLINE : 0xc8643b);
      }
    c.box(x + 4, y + 2, 8, 4, 0xff8c1a, OUTLINE);
    c.rect(x + 6, y + 3, 4, 2, 0xffe08a);
  }
  // 97 plastic table (overlay): white table with two red plastic chairs
  {
    const [x, y] = at(97);
    c.box(x + 3, y + 4, 10, 7, 0xf4f1de, OUTLINE);
    c.box(x, y + 9, 4, 6, 0xd63a3a, OUTLINE);
    c.box(x + 12, y + 9, 4, 6, 0xd63a3a, OUTLINE);
    c.rect(x + 7, y + 5, 2, 2, 0xff8c1a);
  }
  // 98 blue office carpet tiles
  {
    const [x, y] = at(98);
    c.rect(x, y, TILE, TILE, 0x3f5f8a);
    c.rect(x, y, 8, 8, 0x46689a);
    c.rect(x + 8, y + 8, 8, 8, 0x46689a);
    speckle(c, x, y, 0x36537a, 0.08, 98);
  }
  // 99 polished concrete (startup floor)
  {
    const [x, y] = at(99);
    c.rect(x, y, TILE, TILE, 0xb9b6ae);
    speckle(c, x, y, 0xa8a59d, 0.12, 99);
    speckle(c, x, y, 0xcac7bf, 0.06, 100);
    c.rect(x, y + 15, TILE, 1, 0xa09d95);
  }
  // 100 exit (overlay, in the bottom wall): double doors with a green EXIT strip
  {
    const [x, y] = at(100);
    c.box(x + 1, y + 1, 14, 15, 0x7a4b2a, OUTLINE);
    c.rect(x + 2, y + 4, 5, 11, 0xa9744a);
    c.rect(x + 9, y + 4, 5, 11, 0xa9744a);
    c.rect(x + 4, y + 1, 8, 2, 0x2ecc71);
    c.rect(x + 6, y + 9, 1, 2, 0xd4af37);
    c.rect(x + 9, y + 9, 1, 2, 0xd4af37);
  }
  // 101 wall plaque (overlay, on a wall): blank board the brand name is written over
  {
    const [x, y] = at(101);
    c.box(x, y + 3, TILE, 8, 0x2b2d42, OUTLINE);
    c.rect(x + 1, y + 4, 14, 1, 0x3a3f4a);
  }
  // 102 back bar (overlay, on a wall): shelves of bottles
  {
    const [x, y] = at(102);
    c.box(x, y + 1, TILE, 14, 0x3b1f14, OUTLINE);
    const bottles = [0x22b45a, 0xd9a23a, 0x9fe3f5, 0xc0392b, 0x7a4b2a];
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 5; i++) {
        c.rect(x + 2 + i * 3, y + 3 + row * 6, 2, 4, bottles[(i + row) % 5]);
        c.set(x + 2 + i * 3, y + 2 + row * 6, bottles[(i + row) % 5]);
      }
      c.rect(x + 1, y + 7 + row * 6, 14, 1, 0x7a4b2a);
    }
  }
  // 103 snack counter (overlay): popcorn and drinks on a red counter
  {
    const [x, y] = at(103);
    c.box(x, y + 6, TILE, 10, 0xc0392b, OUTLINE);
    c.rect(x, y + 6, TILE, 2, 0xf4f1de);
    c.box(x + 2, y, 6, 7, 0xffffff, OUTLINE);
    c.rect(x + 3, y + 1, 4, 2, 0xffe08a);
    c.rect(x + 3, y + 4, 1, 2, 0xd63a3a);
    c.rect(x + 5, y + 4, 1, 2, 0xd63a3a);
    c.box(x + 10, y + 2, 4, 5, 0x2f8cff, OUTLINE);
  }
}

// Offices: windows, workstations, meeting rooms, pantry, washrooms and the rest (104-127).
function officeTiles(c, at) {
  // 104 office window (overlay, on the top wall): city view through tinted glass
  {
    const [x, y] = at(104);
    c.box(x + 1, y + 1, 14, 12, 0x9fd3ef, 0x6b7380);
    c.rect(x + 2, y + 2, 12, 4, 0xc6e7f7);
    c.rect(x + 3, y + 8, 3, 4, 0x7a8ca3);
    c.rect(x + 7, y + 6, 3, 6, 0x8fa2b8);
    c.rect(x + 11, y + 9, 2, 3, 0x7a8ca3);
    c.rect(x + 8, y + 1, 1, 12, 0x6b7380);
    for (let k = 0; k < 3; k++) c.set(x + 3 + k, y + 4 - k, 0xffffff);
    c.rect(x + 1, y + 13, 14, 1, 0xd6dbe2);
  }
  // 105 workstation (overlay): desk with a monitor, keyboard and a low partition behind
  // 106 workstation, the other half of a bench: monitor, papers and a chai mug
  for (const [id, extra] of [
    [105, "keys"],
    [106, "mug"],
  ]) {
    const [x, y] = at(id);
    c.rect(x, y + 1, TILE, 3, 0x5b7fa6);
    c.rect(x, y + 1, TILE, 1, 0x86a6c9);
    c.box(x, y + 4, TILE, 11, 0xe9e4d8, OUTLINE);
    c.rect(x + 1, y + 5, 14, 1, 0xffffff);
    c.box(x + 3, y + 2, 10, 7, 0x22252f, OUTLINE);
    c.rect(x + 4, y + 3, 8, 4, id === 105 ? 0x57d8f0 : 0x9be38a);
    c.rect(x + 4, y + 3, 3, 1, 0xffffff);
    c.rect(x + 7, y + 9, 2, 1, 0x22252f);
    c.rect(x + 4, y + 11, 8, 2, 0x8d99ae);
    if (extra === "mug") {
      c.rect(x + 1, y + 10, 3, 4, 0xf4f1de);
      c.rect(x + 1, y + 10, 3, 1, 0xd6cfc2);
      c.box(x + 12, y + 10, 3, 3, 0xffffff, OUTLINE);
      c.set(x + 13, y + 11, 0xc68642);
    } else c.rect(x + 12, y + 11, 2, 2, 0x2b2d42);
  }
  // 107 office chair (overlay): black mesh chair on castors
  {
    const [x, y] = at(107);
    c.box(x + 4, y + 2, 8, 6, 0x2b2d42, OUTLINE);
    c.rect(x + 5, y + 3, 6, 1, 0x4a4e69);
    c.box(x + 3, y + 7, 10, 5, 0x3a3d52, OUTLINE);
    c.rect(x + 7, y + 12, 2, 2, OUTLINE);
    c.rect(x + 4, y + 14, 8, 1, OUTLINE);
  }
  // 108 conference table (overlay, joins side by side): glossy dark wood
  {
    const [x, y] = at(108);
    c.rect(x, y + 3, TILE, 10, 0x5a3a24);
    c.rect(x, y + 3, TILE, 1, OUTLINE);
    c.rect(x, y + 12, TILE, 1, OUTLINE);
    c.rect(x, y + 4, TILE, 2, 0x7d5536);
    c.rect(x + 3, y + 7, 4, 1, 0x8c6644);
    c.box(x + 10, y + 7, 3, 3, 0xffffff, OUTLINE);
    c.rect(x + 2, y + 13, 2, 2, OUTLINE);
    c.rect(x + 12, y + 13, 2, 2, OUTLINE);
  }
  // 109 wall TV (overlay, on a wall): video-call screen
  {
    const [x, y] = at(109);
    c.box(x + 1, y + 2, 14, 10, 0x1b1b2f, OUTLINE);
    c.rect(x + 2, y + 3, 6, 4, 0x4f7cc4);
    c.rect(x + 8, y + 3, 6, 4, 0x2a9d8f);
    c.rect(x + 2, y + 7, 6, 4, 0xe07b00);
    c.rect(x + 8, y + 7, 6, 4, 0x6c7a89);
    c.rect(x + 4, y + 4, 2, 2, 0xf1c9a5);
    c.rect(x + 10, y + 4, 2, 2, 0xd9a07a);
    c.rect(x + 4, y + 8, 2, 2, 0xc98d68);
    c.rect(x + 7, y + 12, 2, 2, 0x22252f);
  }
  // 110 glass door (overlay, in a glass wall; walk-through): frosted band and a steel handle
  {
    const [x, y] = at(110);
    c.rect(x, y, TILE, TILE, 0xe3f3fa);
    c.rect(x, y, 1, TILE, 0x7f8c9a);
    c.rect(x + 15, y, 1, TILE, 0x7f8c9a);
    c.rect(x + 1, y + 6, 14, 3, 0xf7fbfd);
    c.rect(x + 11, y + 5, 1, 6, 0x5d6a78);
    c.rect(x + 1, y + 15, 14, 1, 0xb8c4cf);
  }
  // 111 brand wall (blocks): dark feature wall with a light strip, the Company's name goes on it
  {
    const [x, y] = at(111);
    c.rect(x, y, TILE, TILE, 0x2b2d42);
    c.rect(x, y, TILE, 1, 0x4a4e69);
    c.rect(x, y + 3, TILE, 1, 0xffe8a3);
    speckle(c, x, y + 5, 0x34374f, 0.12, 111, 8);
    c.rect(x, y + 13, TILE, 2, 0x1b1b2f);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 112 printer (overlay): big office printer with a paper tray
  {
    const [x, y] = at(112);
    c.box(x + 1, y + 3, 14, 12, 0xd6dbe2, OUTLINE);
    c.rect(x + 2, y + 4, 12, 2, 0xf4f6f8);
    c.rect(x + 3, y + 7, 10, 2, 0x5d6a78);
    c.rect(x + 4, y + 1, 8, 3, 0xffffff);
    c.rect(x + 11, y + 10, 2, 1, 0x2ecc71);
    c.rect(x + 3, y + 11, 6, 2, 0x8d99ae);
  }
  // 113 water cooler (overlay): blue bottle on a white stand
  {
    const [x, y] = at(113);
    c.box(x + 5, y, 6, 6, 0x7fc8f8, OUTLINE);
    c.rect(x + 6, y + 1, 2, 3, 0xc6e7f7);
    c.box(x + 4, y + 6, 8, 9, 0xf4f1de, OUTLINE);
    c.set(x + 6, y + 9, 0x2f8cff);
    c.set(x + 9, y + 9, 0xd63a3a);
  }
  // 114 chai counter (overlay): steel urn, glasses and a biscuit jar on a counter
  {
    const [x, y] = at(114);
    c.box(x, y + 7, TILE, 9, 0x8b5a33, OUTLINE);
    c.rect(x, y + 7, TILE, 2, 0xe8dfcc);
    c.box(x + 1, y + 1, 6, 7, 0xc9ccd1, OUTLINE);
    c.rect(x + 2, y + 2, 2, 4, 0xeef0f2);
    c.set(x + 7, y + 5, 0x5d6a78);
    c.box(x + 8, y + 4, 3, 4, 0xe3a35a, OUTLINE);
    c.box(x + 12, y + 3, 3, 5, 0xffe08a, OUTLINE);
  }
  // 115 foosball table (overlay)
  {
    const [x, y] = at(115);
    c.box(x + 1, y + 2, 14, 11, 0x22b45a, 0x5a3a24);
    c.rect(x + 1, y + 2, 14, 1, 0x7d5536);
    for (const i of [4, 8, 12]) c.rect(x, y + i - 1, TILE, 1, 0x8d99ae);
    for (const i of [3, 7, 11]) c.rect(x + i, y + 4, 2, 2, i === 7 ? 0xd63a3a : 0x2f8cff);
    c.rect(x + 2, y + 13, 2, 2, OUTLINE);
    c.rect(x + 12, y + 13, 2, 2, OUTLINE);
  }
  // 116 washroom door (overlay, in a wall): door with a man-and-woman sign
  {
    const [x, y] = at(116);
    c.box(x + 2, y + 1, 12, 15, 0x6c7a89, OUTLINE);
    c.box(x + 4, y + 3, 8, 5, 0xffffff, OUTLINE);
    c.rect(x + 5, y + 4, 1, 1, 0x2f8cff);
    c.rect(x + 5, y + 5, 1, 2, 0x2f8cff);
    c.rect(x + 9, y + 4, 1, 1, 0xd63a3a);
    c.rect(x + 8, y + 5, 3, 2, 0xd63a3a);
    c.rect(x + 7, y + 4, 1, 3, 0x8d99ae);
    c.rect(x + 11, y + 10, 1, 2, 0xd4af37);
  }
  // 117 grey loop carpet, 118 green carpet, 119 warm orange carpet (floors)
  for (const [id, base, dot] of [
    [117, 0x55606e, 0x4a5461],
    [118, 0x4f7d5b, 0x456f50],
    [119, 0xd9823b, 0xc57430],
  ]) {
    const [x, y] = at(id);
    c.rect(x, y, TILE, TILE, base);
    for (let j = 1; j < TILE; j += 3) for (let i = (j % 2) * 2; i < TILE; i += 4) c.set(x + i, y + j, dot);
  }
  // 120 manager's desk (overlay): wide wooden desk, monitor, files and a nameplate
  {
    const [x, y] = at(120);
    c.box(x, y + 5, TILE, 10, 0x7a4b2a, OUTLINE);
    c.rect(x + 1, y + 6, 14, 1, 0xa9744a);
    c.box(x + 2, y + 1, 7, 6, 0x22252f, OUTLINE);
    c.rect(x + 3, y + 2, 5, 3, 0x57d8f0);
    c.box(x + 10, y + 4, 5, 3, 0xf4f1de, OUTLINE);
    c.rect(x + 5, y + 10, 6, 2, 0xd4af37);
  }
  // 121 server room door (overlay, in a wall): steel door with a keypad and a warning strip
  {
    const [x, y] = at(121);
    c.box(x + 2, y + 1, 12, 15, 0x8d99ae, OUTLINE);
    c.rect(x + 3, y + 2, 10, 1, 0xc9ccd1);
    c.rect(x + 3, y + 4, 10, 2, 0xffd23f);
    for (let i = 3; i < 13; i += 2) c.set(x + i, y + 5, OUTLINE);
    c.box(x + 10, y + 8, 3, 4, 0x2b2d42, OUTLINE);
    c.set(x + 11, y + 9, 0xd63a3a);
  }
  // 122 access turnstile (overlay): card reader gate
  {
    const [x, y] = at(122);
    c.box(x + 1, y + 3, 4, 12, 0x5d6a78, OUTLINE);
    c.box(x + 11, y + 3, 4, 12, 0x5d6a78, OUTLINE);
    c.rect(x + 2, y + 4, 2, 1, 0x2ecc71);
    c.rect(x + 12, y + 4, 2, 1, 0x2ecc71);
    c.rect(x + 5, y + 8, 6, 1, 0xc9ccd1);
  }
  // 123 shop shutter (overlay, over a shop door): rolled-down ribbed steel with a lock
  {
    const [x, y] = at(123);
    c.box(x, y, TILE, TILE, 0x9aa3ad, OUTLINE);
    for (let j = 2; j < 15; j += 2) c.rect(x + 1, y + j, 14, 1, 0x7f8893);
    c.rect(x + 1, y + 1, 14, 1, 0x5d6a78);
    c.box(x + 6, y + 11, 4, 4, 0xd4af37, OUTLINE);
  }
  // 124 suitcase (overlay): a wheelie bag with a tag
  {
    const [x, y] = at(124);
    c.rect(x + 6, y + 2, 4, 1, OUTLINE);
    c.rect(x + 6, y + 2, 1, 3, OUTLINE);
    c.rect(x + 9, y + 2, 1, 3, OUTLINE);
    c.box(x + 4, y + 5, 8, 9, 0x9b2335, OUTLINE);
    c.rect(x + 5, y + 7, 6, 1, 0xc0394c);
    c.rect(x + 5, y + 14, 2, 2, OUTLINE);
    c.rect(x + 9, y + 14, 2, 2, OUTLINE);
    c.rect(x + 11, y + 6, 2, 3, 0xffd23f);
  }
  // 125 notice board (overlay, on a wall): cork with pinned notes
  {
    const [x, y] = at(125);
    c.box(x + 1, y + 1, 14, 11, 0xc68642, 0x7a4b2a);
    c.rect(x + 3, y + 3, 4, 3, 0xffffff);
    c.rect(x + 8, y + 3, 5, 4, 0xffe08a);
    c.rect(x + 4, y + 7, 5, 3, 0x9fe3f5);
    c.set(x + 5, y + 3, 0xd63a3a);
    c.set(x + 10, y + 3, 0x2f8cff);
  }
  // 126 cafeteria table (overlay): round table with steel tiffins and two stools
  {
    const [x, y] = at(126);
    c.box(x + 1, y + 6, 3, 4, 0xe07b00, OUTLINE);
    c.box(x + 12, y + 6, 3, 4, 0xe07b00, OUTLINE);
    c.box(x + 4, y + 3, 8, 9, 0xf4f1de, OUTLINE);
    c.rect(x + 5, y + 4, 6, 1, 0xffffff);
    c.box(x + 5, y + 5, 3, 4, 0xc9ccd1, OUTLINE);
    c.box(x + 9, y + 7, 2, 2, 0xffd23f, OUTLINE);
    c.rect(x + 7, y + 12, 2, 3, OUTLINE);
  }
  // 127 visitor sofa (overlay): long grey lobby sofa with cushions
  {
    const [x, y] = at(127);
    c.box(x, y + 3, TILE, 9, 0x4a4e69, OUTLINE);
    c.box(x + 1, y + 7, 14, 6, 0x6c7086, OUTLINE);
    c.rect(x + 3, y + 5, 3, 3, 0xffb703);
    c.rect(x + 10, y + 5, 3, 3, 0x2a9d8f);
    c.rect(x + 1, y + 13, 2, 2, OUTLINE);
    c.rect(x + 13, y + 13, 2, 2, OUTLINE);
  }
}

// Tileset: 4 columns; ids 0-11 are indoor, 12-63 outdoor, 64 onward furniture for generated interiors. Tile ids (0-based) are listed in docs/art-pipeline.md.
const TILE_COUNT = 128;
function tileset() {
  const c = new Canvas(TILE * 4, TILE * Math.ceil(TILE_COUNT / 4));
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
  outdoorTiles(c, at);
  outletTiles(c, at);
  interiorTiles(c, at);
  officeTiles(c, at);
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

// Non-player characters: several 3x4 sheets side by side, each laid out like avatar.png.
// Order matters; src/shared/world/tiles.ts names them.
const PEOPLE = [
  // 0 aunty: pink saree, hair in a bun
  { top: 0xe84a8a, trim: 0xffd23f, legs: 0xe84a8a, skin: 0xd9a07a, hair: 0x2b2d42, style: "bun", long: true },
  // 1 uncle: white kurta-pyjama, grey hair
  { top: 0xf4f1de, trim: 0xc9c2a8, legs: 0xe6e1cf, skin: 0xe0b08a, hair: 0xa8a8b0, style: "short" },
  // 2 office guy: blue shirt, dark trousers, lanyard
  { top: 0x4f7cc4, trim: 0xd63a3a, legs: 0x2b2d42, skin: 0xc98d68, hair: 0x2b2d42, style: "short" },
  // 3 security guard: grey-blue uniform and cap
  { top: 0x6b7fa8, trim: 0xffd23f, legs: 0x2b2d42, skin: 0xb97d5a, hair: 0x2b2d42, style: "cap" },
  // 4 student: green tee, jeans
  { top: 0x2ecc71, trim: 0x1f9e55, legs: 0x3a5a8c, skin: 0xe8b894, hair: 0x5a3a22, style: "short" },
  // 5 office woman: yellow kurti, long hair
  { top: 0xffb703, trim: 0xe07b00, legs: 0xf4f1de, skin: 0xd9a07a, hair: 0x2b2d42, style: "long" },
];

function person(c, ox, p) {
  ["down", "left", "right", "up"].forEach((dir, row) => {
    for (let f = 0; f < 3; f++) {
      const x = ox + f * TILE;
      const y = row * TILE;
      const step = f === 1 ? -1 : f === 2 ? 1 : 0;
      c.rect(x + 5, y + 12, 2, step > 0 ? 2 : 3, OUTLINE);
      c.rect(x + 9, y + 12, 2, step < 0 ? 2 : 3, OUTLINE);
      c.set(x + 5, y + 12, p.legs);
      c.set(x + 9, y + 12, p.legs);
      c.box(x + 4, y + 6, 8, p.long ? 8 : 7, p.top, OUTLINE);
      c.rect(x + 5, y + 7, 6, 1, p.trim);
      if (dir === "left") c.rect(x + 5, y + 8, 1, 4, p.trim);
      if (dir === "right") c.rect(x + 10, y + 8, 1, 4, p.trim);
      if (p.style === "long" && dir !== "down") c.rect(x + 4, y + 5, 8, 4, p.hair);
      c.box(x + 4, y + 1, 8, 6, p.skin, OUTLINE);
      if (dir === "up") c.rect(x + 5, y + 2, 6, 4, p.hair);
      else c.rect(x + 5, y + 2, 6, 2, p.hair);
      if (p.style === "long" && dir === "down") {
        c.rect(x + 4, y + 2, 1, 6, p.hair);
        c.rect(x + 11, y + 2, 1, 6, p.hair);
      }
      if (p.style === "bun") c.box(x + 6, y, 4, 3, p.hair, OUTLINE);
      if (p.style === "cap") {
        c.rect(x + 4, y + 1, 8, 2, 0x2b3a5a);
        if (dir === "down") c.rect(x + 4, y + 3, 8, 1, 0x1a2238);
        c.set(x + 7, y + 1, 0xffd23f);
      }
      if (dir === "down") {
        c.set(x + 6, y + 5, OUTLINE);
        c.set(x + 9, y + 5, OUTLINE);
      }
      if (dir === "left") c.set(x + 5, y + 5, OUTLINE);
      if (dir === "right") c.set(x + 10, y + 5, OUTLINE);
    }
  });
}

function npcs() {
  const c = new Canvas(TILE * 3 * PEOPLE.length, TILE * 4);
  PEOPLE.forEach((p, i) => {
    person(c, i * TILE * 3, p);
  });
  return c;
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "tileset.png"), tileset().png());
writeFileSync(join(OUT, "avatar.png"), avatar().png());
writeFileSync(join(OUT, "npcs.png"), npcs().png());
// Brand emblems: 16x16 frames, 8 per row, in the order of data/world/emblems.json (brands, companies, kinds).
const EMBLEM_IDS = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "data", "world", "emblems.json"), "utf8"),
);
const emblemOrder = [...EMBLEM_IDS.brands, ...EMBLEM_IDS.companies, ...EMBLEM_IDS.kinds];
writeFileSync(join(OUT, "emblems.png"), paintEmblems(Canvas, emblemOrder).png());
console.log("Wrote tileset.png, avatar.png, npcs.png and emblems.png to", OUT);
