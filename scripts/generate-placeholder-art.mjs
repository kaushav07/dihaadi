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

// Markets, landmarks and parks (ids 144-204). Ids 128-143 are reserved and stay transparent.
function alphaAt(c, x, y) {
  return c.px[(y * c.w + x) * 4 + 3];
}

// Outlines every painted pixel of an overlay tile by darkening its transparent neighbours.
function autoOutline(c, x, y) {
  const todo = [];
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      if (!alphaAt(c, x + i, y + j)) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = i + dx;
        const ny = j + dy;
        if (nx >= 0 && ny >= 0 && nx < TILE && ny < TILE && !alphaAt(c, x + nx, y + ny)) todo.push([x + nx, y + ny]);
      }
    }
  }
  for (const [px, py] of todo) c.set(px, py, OUTLINE);
}

// Rows of [row, firstColumn, lastColumn].
function spans(c, x, y, rows, hex) {
  for (const [j, a, b] of rows) c.rect(x + a, y + j, b - a + 1, 1, hex);
}

// A disc that wraps around the tile edges, so repeated tiles join up.
function wrapDisc(c, x, y, cx, cy, r, hex) {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r * r + 1) c.set(x + ((cx + dx + 32) % TILE), y + ((cy + dy + 32) % TILE), hex);
    }
  }
}

function wheel(c, x, y, cx, cy, r = 3) {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= r + 0.4 && d >= r - 1) c.set(x + cx + dx, y + cy + dy, 0x2b2d36);
      else if (d < r - 1) c.set(x + cx + dx, y + cy + dy, 0x9aa3b0);
    }
  }
  c.set(x + cx, y + cy, 0x2b2d36);
}

// A table of goods under a striped awning.
function stall(c, x, y, stripe, goods) {
  awning(c, x, y, stripe, 0xffffff);
  c.rect(x, y + 7, 1, 4, OUTLINE);
  c.rect(x + 15, y + 7, 1, 4, OUTLINE);
  for (let i = 0; i < 6; i++) {
    const g = goods[i % goods.length];
    c.rect(x + 2 + i * 2, y + 8, 2, 2, g);
    c.set(x + 2 + i * 2, y + 8, 0xffffff);
  }
  c.box(x, y + 10, TILE, 6, 0xa9774a, OUTLINE);
  c.rect(x + 1, y + 11, 14, 1, 0xd2a06a);
  c.rect(x + 1, y + 14, 14, 1, 0x7d5632);
}

// Round dome shading: light from the top left, four bands.
function domeTile(c, x, y, pal) {
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      const t = j * 0.6 + i * 0.25 + Math.abs(i - 7.5) * 0.3;
      c.set(x + i, y + j, pal[Math.min(3, Math.floor(t / 4))]);
    }
  }
  c.rect(x + 4, y + 3, 3, 1, 0xffffff);
  c.rect(x + 4, y + 4, 1, 2, 0xffffff);
}

function zoneTiles(c, at) {
  const T = (id, fn) => {
    const [x, y] = at(id);
    fn(x, y);
  };
  const W = 0xffffff;
  // 144-148 market stalls: red, blue, yellow, green, pink awnings
  [
    [144, 0xe0342e, [0xffd23f, 0xff8a1f, 0xd6361e]],
    [145, 0x2f7fd9, [0xf4f1de, 0x2ecc71, 0xffd23f]],
    [146, 0xffc21a, [0xe84a8a, 0xd6361e, 0x4f7cc4]],
    [147, 0x2ecc71, [0xff8a1f, 0xf4f1de, 0xb44fd0]],
    [148, 0xf06ba8, [0x4f7cc4, 0xffd23f, 0x2ecc71]],
  ].forEach(([id, col, goods]) => {
    T(id, (x, y) => stall(c, x, y, col, goods));
  });
  // 149 clothes rack
  T(149, (x, y) => {
    c.rect(x + 1, y + 1, 14, 1, OUTLINE);
    c.rect(x + 1, y + 2, 14, 1, 0xb8c0cc);
    c.rect(x + 1, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 14, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 1, y + 15, 3, 1, OUTLINE);
    c.rect(x + 12, y + 15, 3, 1, OUTLINE);
    const items = [
      [2, 5, 0xe84a8a],
      [5, 9, 0x3a5a8c],
      [8, 5, 0xffb703],
      [11, 9, 0x4f7cc4],
    ];
    for (const [ix, h, col] of items) {
      c.box(x + ix, y + 3, 4, h, col, OUTLINE);
      c.rect(x + ix + 1, y + 4, 2, 1, h === 9 ? 0x5b7fa6 : W);
    }
  });
  // 150 shoe pile on a sheet
  T(150, (x, y) => {
    c.box(x + 0, y + 10, 16, 5, 0x4f7cc4, OUTLINE);
    c.rect(x + 1, y + 11, 14, 1, 0x86a6c9);
    for (const [sx, sy, col] of [
      [4, 6, 0x2b2d42],
      [8, 6, 0xf4f1de],
      [2, 9, 0xd6361e],
      [6, 9, 0xffd23f],
      [10, 9, 0x2ecc71],
      [12, 6, 0xb44fd0],
    ]) {
      c.box(x + sx, y + sy, 4, 3, col, OUTLINE);
      c.rect(x + sx + 1, y + sy + 1, 2, 1, W);
    }
  });
  // 151 jewellery tray: velvet tray, bangles and a jhumka stand
  T(151, (x, y) => {
    c.rect(x + 7, y + 2, 2, 7, 0xa9b3c0);
    c.rect(x + 3, y + 2, 10, 1, OUTLINE);
    c.rect(x + 3, y + 3, 10, 1, 0xdfe6ee);
    for (const jx of [3, 6, 9, 12]) {
      c.rect(x + jx, y + 4, 1, 2, 0xdfe6ee);
      c.rect(x + jx - 1, y + 6, 3, 2, 0xffd23f);
      c.set(x + jx, y + 8, 0xdfe6ee);
    }
    c.box(x, y + 9, 16, 6, 0x8a1c3a, OUTLINE);
    c.rect(x + 1, y + 10, 14, 1, 0xb02a4e);
    for (const bx of [2, 6, 10]) {
      c.rect(x + bx, y + 11, 3, 1, 0xdfe6ee);
      c.rect(x + bx, y + 13, 3, 1, 0xdfe6ee);
      c.set(x + bx, y + 12, 0xdfe6ee);
      c.set(x + bx + 2, y + 12, 0xdfe6ee);
    }
    c.rect(x + 14, y + 11, 1, 3, 0xffd23f);
  });
  // 152 chaat cart
  T(152, (x, y) => {
    c.box(x + 1, y + 8, 14, 6, 0x9a6b43, OUTLINE);
    c.rect(x + 2, y + 9, 12, 1, 0xc08a58);
    c.box(x + 1, y + 2, 8, 6, 0xcfeaf5, OUTLINE);
    c.rect(x + 2, y + 3, 6, 1, W);
    for (const [gx, gy, col] of [
      [2, 5, 0xf5a623],
      [4, 5, 0xd6a35a],
      [6, 5, 0xd6a35a],
      [3, 6, 0xd6361e],
      [5, 6, 0xffd23f],
      [7, 6, 0xf5a623],
    ])
      c.set(x + gx, y + gy, col);
    c.box(x + 10, y + 3, 5, 5, 0xb8c0cc, OUTLINE);
    c.rect(x + 11, y + 4, 1, 3, W);
    c.rect(x + 10, y + 2, 5, 1, OUTLINE);
    c.set(x + 12, y + 1, 0x6b7380);
    c.box(x + 3, y + 13, 3, 3, 0x2b2d36, OUTLINE);
    c.box(x + 11, y + 13, 3, 3, 0x2b2d36, OUTLINE);
  });
  // 153 momo steamer
  T(153, (x, y) => {
    for (const [sx, sy, col] of [
      [7, 0, W],
      [9, 1, 0xdfe6ee],
      [6, 1, 0xdfe6ee],
      [8, 2, W],
    ])
      c.set(x + sx, y + sy, col);
    c.box(x + 5, y + 3, 6, 2, 0xdfe6ee, OUTLINE);
    for (const by of [5, 7, 9]) {
      c.box(x + 4, y + by, 8, 3, 0xc7ced8, OUTLINE);
      c.rect(x + 5, y + by + 1, 6, 1, 0xe9eef4);
    }
    c.box(x + 1, y + 11, 14, 5, 0xd6523a, OUTLINE);
    c.rect(x + 2, y + 12, 12, 1, 0xf07a5a);
    c.rect(x + 4, y + 14, 3, 1, 0xffd23f);
  });
  // 154 juice cart
  T(154, (x, y) => {
    for (const sx of [2, 4, 6]) {
      c.rect(x + sx, y + 1, 1, 8, 0x4f9a3a);
      c.set(x + sx, y + 3, 0xa6ee6e);
      c.set(x + sx, y + 6, 0xa6ee6e);
    }
    c.set(x + 2, y + 1, OUTLINE);
    c.box(x + 9, y + 2, 5, 5, 0xb8c0cc, OUTLINE);
    c.set(x + 11, y + 4, 0x6b7380);
    c.rect(x + 11, y + 3, 1, 3, W);
    c.rect(x + 12, y + 7, 1, 2, OUTLINE);
    c.box(x + 1, y + 9, 14, 5, 0xe0b04a, OUTLINE);
    c.rect(x + 2, y + 10, 12, 1, 0xf5d070);
    for (const [fx, col] of [
      [2, 0xff8a1f],
      [4, 0x6ab04c],
      [6, 0xff8a1f],
    ]) {
      c.set(x + fx, y + 8, col);
      c.set(x + fx + 1, y + 8, col);
    }
    c.box(x + 3, y + 13, 3, 3, 0x2b2d36, OUTLINE);
    c.box(x + 11, y + 13, 3, 3, 0x2b2d36, OUTLINE);
  });
  // 155 book pile
  T(155, (x, y) => {
    c.box(x, y + 12, 16, 3, 0x7a5a8c, OUTLINE);
    for (const [bx, by, bw, col] of [
      [1, 9, 7, 0xd6361e],
      [2, 6, 6, 0x4f7cc4],
      [1, 3, 5, 0x2ecc71],
      [9, 9, 6, 0xffb703],
      [10, 6, 4, 0xb44fd0],
    ]) {
      c.box(x + bx, y + by, bw, 4, col, OUTLINE);
      c.rect(x + bx + 1, y + by + 1, bw - 2, 1, 0xf4f1de);
    }
  });
  // 156 spice sacks
  T(156, (x, y) => {
    [
      [0, 0xd6361e, 0xff6a4a],
      [5, 0xffb703, 0xffdf6e],
      [10, 0x8a4a22, 0xb67a46],
    ].forEach(([sx, col, hi]) => {
      c.rect(x + sx + 1, y + 6, 4, 1, col);
      c.rect(x + sx, y + 7, 5, 2, col);
      c.set(x + sx + 1, y + 6, hi);
      c.set(x + sx + 2, y + 7, hi);
      c.box(x + sx, y + 8, 5, 7, 0xc9a063, OUTLINE);
      c.rect(x + sx + 1, y + 9, 3, 1, col);
      c.rect(x + sx + 1, y + 12, 3, 1, 0xa07840);
    });
  });
  // 157 phone-cover board
  T(157, (x, y) => {
    c.box(x + 1, y + 1, 14, 13, 0xd8c9a8, OUTLINE);
    const cols = [0xe84a8a, 0x4f7cc4, 0xffd23f, 0x2ecc71, 0xb44fd0, 0xff8a1f, 0x57d8f0, 0xd6361e];
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 3; i++) {
        const col = cols[Math.floor(noise(i, j, 5) * cols.length)];
        c.rect(x + 3 + i * 4, y + 2 + j * 3, 3, 2, col);
        c.set(x + 3 + i * 4, y + 2 + j * 3, W);
      }
    }
    c.rect(x + 3, y + 14, 2, 2, OUTLINE);
    c.rect(x + 11, y + 14, 2, 2, OUTLINE);
  });
  // 158 tarp roof
  T(158, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [1, 3, 12],
        [2, 2, 13],
      ],
      0x5aa0f0,
    );
    c.rect(x, y + 3, TILE, 5, 0x2f7fd9);
    c.rect(x, y + 3, TILE, 1, 0x5aa0f0);
    for (let k = 0; k < 5; k++) c.set(x + 2 + k * 3, y + 4 + (k % 2) * 2, 0x2262b0);
    c.rect(x + 3, y + 5, 2, 1, 0x2262b0);
    c.rect(x + 9, y + 6, 3, 1, 0x2262b0);
    for (let i = 0; i < TILE; i += 4) c.rect(x + i, y + 8, 3, 1, 0x2262b0);
    autoOutline(c, x, y);
    for (const rx of [1, 14]) {
      c.rect(x + rx, y + 9, 1, 5, 0xd2b48c);
      c.set(x + rx, y + 14, OUTLINE);
    }
  });
  // 159 crowd barrier
  T(159, (x, y) => {
    c.box(x, y + 4, TILE, 6, 0xffd23f, OUTLINE);
    for (let j = 0; j < 4; j++) for (let i = 1; i < 15; i++) if ((i + j) % 4 === 0) c.set(x + i, y + 5 + j, 0x22252f);
    c.box(x + 1, y + 10, 3, 5, 0x8d99ae, OUTLINE);
    c.box(x + 12, y + 10, 3, 5, 0x8d99ae, OUTLINE);
    c.rect(x + 2, y + 11, 1, 3, 0xdfe6ee);
    c.rect(x + 13, y + 11, 1, 3, 0xdfe6ee);
  });
  // 160 cycle rickshaw (side view)
  T(160, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [1, 2, 8],
        [2, 1, 9],
        [3, 1, 9],
        [4, 1, 9],
      ],
      0xffd23f,
    );
    c.rect(x + 1, y + 4, 9, 1, 0xe0a417);
    c.rect(x + 2, y + 5, 1, 3, 0x6b7380);
    c.rect(x + 9, y + 5, 1, 3, 0x6b7380);
    c.rect(x + 2, y + 8, 8, 2, 0xd63a3a);
    c.rect(x + 2, y + 8, 8, 1, 0xf07a5a);
    c.rect(x + 9, y + 10, 5, 1, 0x3b3b44);
    c.rect(x + 12, y + 5, 1, 5, 0x3b3b44);
    c.rect(x + 11, y + 5, 3, 1, 0x3b3b44);
    c.rect(x + 11, y + 8, 2, 1, 0x2b2d42);
    wheel(c, x, y, 4, 12, 3);
    wheel(c, x, y, 12, 12, 3);
    autoOutline(c, x, y);
  });
  // 161 market floor: dusty paving with litter
  T(161, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x9a8f80);
    speckle(c, x, y, 0x877d70, 0.16, 61);
    speckle(c, x, y, 0xaaa090, 0.1, 62);
    c.rect(x, y + 7, TILE, 1, 0x7c7266);
    c.rect(x + 3, y, 1, 7, 0x7c7266);
    c.rect(x + 11, y + 8, 1, 7, 0x7c7266);
    c.rect(x, y + 15, TILE, 1, 0x7c7266);
    c.set(x + 6, y + 3, 0xd63a3a);
    c.set(x + 14, y + 11, 0xffd23f);
    c.set(x + 8, y + 12, W);
    c.set(x + 2, y + 10, 0x57d8f0);
  });
  // 162 utensil stack
  T(162, (x, y) => {
    for (let k = 0; k < 3; k++) c.box(x + 2, y + 4 + k * 2, 6, 3, 0xe4e9f0, OUTLINE);
    c.box(x + 1, y + 9, 8, 6, 0xc7ced8, OUTLINE);
    c.rect(x + 2, y + 10, 1, 4, W);
    c.rect(x + 2, y + 12, 6, 1, 0x9aa3b0);
    c.box(x + 9, y + 5, 6, 10, 0xb8c0cc, OUTLINE);
    c.rect(x + 10, y + 6, 1, 8, W);
    c.rect(x + 10, y + 9, 4, 1, 0x8f99a8);
    c.box(x + 9, y + 3, 6, 3, 0xdfe6ee, OUTLINE);
  });
  // 163 garland stall
  T(163, (x, y) => {
    c.rect(x, y, TILE, 1, OUTLINE);
    c.rect(x, y + 1, TILE, 1, 0x8a5a36);
    c.rect(x, y + 2, 1, 14, 0x8a5a36);
    c.rect(x + 15, y + 2, 1, 14, 0x8a5a36);
    for (const [gx, len] of [
      [2, 9],
      [5, 12],
      [8, 7],
      [11, 11],
    ]) {
      for (let j = 0; j < len; j++) {
        const col = j % 2 ? 0xffd23f : 0xff8a1f;
        c.rect(x + gx, y + 2 + j, 2, 1, col);
      }
      c.set(x + gx, y + 2 + len, 0x2ecc71);
      c.set(x + gx + 1, y + 2 + len, 0xd6361e);
    }
    c.rect(x + 13, y + 2, 1, 6, 0xd6361e);
  });
  // 164 gadget table
  T(164, (x, y) => {
    c.box(x, y + 9, TILE, 6, 0x5b7fa6, OUTLINE);
    c.rect(x + 1, y + 10, 14, 1, 0x86a6c9);
    c.box(x + 1, y + 5, 4, 4, W, OUTLINE);
    c.rect(x + 2, y + 3, 2, 2, 0xdfe6ee);
    c.set(x + 2, y + 3, OUTLINE);
    c.set(x + 3, y + 3, OUTLINE);
    c.box(x + 6, y + 5, 4, 4, 0x2b2d42, OUTLINE);
    c.rect(x + 7, y + 6, 2, 2, 0x4f7cc4);
    for (const ex of [11, 13]) {
      c.box(x + ex, y + 5, 3, 3, W, OUTLINE);
    }
    c.rect(x + 12, y + 8, 1, 1, 0xdfe6ee);
    c.rect(x + 11, y + 12, 4, 1, 0x2b2d42);
    c.rect(x + 2, y + 12, 5, 1, 0xe84a8a);
  });
  // 165 handicraft stall
  T(165, (x, y) => {
    c.box(x + 1, y + 1, 5, 7, 0xd6361e, OUTLINE);
    c.rect(x + 2, y + 2, 3, 1, 0xffd23f);
    c.rect(x + 2, y + 4, 3, 1, 0x2f7fd9);
    c.rect(x + 2, y + 6, 3, 1, 0xffd23f);
    c.rect(x + 7, y + 1, 9, 1, 0x6b4a2b);
    [0x2f7fd9, W, 0xd6361e, 0x2ecc71, 0xffd23f].forEach((col, k) => {
      c.rect(x + 7 + k * 2, y + 2, 1, 2, col);
    });
    c.box(x + 9, y + 5, 4, 5, 0xe3a11a, OUTLINE);
    c.rect(x + 10, y + 3, 2, 2, 0xf5c542);
    c.set(x + 11, y + 6, 0xfff2a8);
    c.box(x, y + 10, TILE, 5, 0x9a6b43, OUTLINE);
    c.box(x + 2, y + 8, 4, 3, 0xe3a11a, OUTLINE);
    c.set(x + 3, y + 9, 0xfff2a8);
    c.rect(x + 7, y + 11, 3, 2, 0xd6361e);
  });
  // 166 sweets counter
  T(166, (x, y) => {
    c.box(x, y + 5, TILE, 10, 0xe9f6fb, OUTLINE);
    c.rect(x + 1, y + 6, 14, 1, W);
    for (const lx of [2, 5, 8]) {
      c.rect(x + lx, y + 8, 2, 2, 0xf5a623);
      c.set(x + lx, y + 8, 0xffd23f);
    }
    for (let k = 0; k < 3; k++) {
      c.set(x + 11 + k, y + 8 + (k % 2), 0xff7a1a);
      c.set(x + 11 + k, y + 9 - (k % 2), 0xffb04a);
    }
    c.rect(x + 1, y + 10, 14, 1, 0xb8c0cc);
    c.rect(x + 2, y + 11, 3, 2, 0xf2f2f2);
    c.rect(x + 6, y + 11, 3, 2, 0xf4a6c0);
    c.rect(x + 10, y + 11, 3, 2, 0x9ad77a);
    c.rect(x + 1, y + 13, 14, 2, 0x9a6b43);
    c.rect(x + 1, y + 2, 4, 3, 0xf5a623);
    c.box(x + 1, y + 2, 4, 3, 0xf5a623, OUTLINE);
    c.set(x + 2, y + 3, 0xffd23f);
  });
  // 167 chai cart
  T(167, (x, y) => {
    c.set(x + 7, y, W);
    c.set(x + 8, y + 1, 0xdfe6ee);
    c.set(x + 6, y + 1, 0xdfe6ee);
    c.box(x + 5, y + 2, 5, 4, 0xc7ced8, OUTLINE);
    c.rect(x + 6, y + 3, 1, 2, W);
    c.rect(x + 3, y + 3, 2, 1, 0xc7ced8);
    c.set(x + 2, y + 3, OUTLINE);
    c.rect(x + 10, y + 3, 1, 3, 0x6b7380);
    c.box(x + 4, y + 6, 7, 3, 0x2b2d36, OUTLINE);
    c.set(x + 6, y + 7, 0xff8a1f);
    c.set(x + 8, y + 7, 0xffd23f);
    c.box(x + 1, y + 9, 14, 5, 0x9a6b43, OUTLINE);
    c.rect(x + 2, y + 10, 12, 1, 0xc08a58);
    for (const gx of [12, 13, 14]) {
      c.rect(x + gx, y + 7, 1, 2, gx % 2 ? 0xe0a030 : 0xf5d070);
    }
    c.box(x + 3, y + 13, 3, 3, 0x2b2d36, OUTLINE);
    c.box(x + 11, y + 13, 3, 3, 0x2b2d36, OUTLINE);
  });
  // 168 sandstone wall
  T(168, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xb5533a);
    speckle(c, x, y, 0xa44a33, 0.08, 68);
    speckle(c, x, y, 0xcf6e4a, 0.08, 69);
    for (let r = 0; r < 4; r++) {
      c.rect(x, y + r * 4 + 3, TILE, 1, 0x8f3f2c);
      const jx = r % 2 ? 4 : 12;
      for (const k of [0, 8]) c.rect(x + ((jx + k) % TILE), y + r * 4, 1, 3, 0x8f3f2c);
    }
    c.rect(x, y, TILE, 1, 0xd98258);
    c.rect(x, y + 13, TILE, 2, 0x8f3f2c);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 169 rampart: crenellated top seen from above
  T(169, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x8f3f2c);
    c.rect(x, y + 9, TILE, 6, 0xcf6e4a);
    speckle(c, x, y + 9, 0xb5533a, 0.12, 169, 6);
    c.rect(x, y + 9, TILE, 1, 0xe39a6e);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
    for (const mx of [1, 9]) {
      c.rect(x + mx - 1, y, 7, 8, OUTLINE);
      c.rect(x + mx, y + 1, 5, 7, 0xd98258);
      c.rect(x + mx, y + 1, 5, 2, 0xefa478);
      c.rect(x + mx + 4, y + 3, 1, 5, 0xb5533a);
      c.rect(x + mx, y + 7, 5, 1, 0xb5533a);
    }
    c.rect(x, y + 8, TILE, 1, OUTLINE);
  });
  // 170 marble wall with an inlay band
  T(170, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xf2efe8);
    c.rect(x, y, TILE, 2, W);
    speckle(c, x, y + 2, 0xdcd8d0, 0.06, 170, 11);
    c.rect(x, y + 4, TILE, 6, 0x3f7d5a);
    c.rect(x, y + 4, TILE, 1, 0xdcd8d0);
    c.rect(x, y + 9, TILE, 1, 0xdcd8d0);
    for (const dx of [2, 6, 10, 14]) {
      c.rect(x + dx - 1, y + 6, 3, 1, 0xd6361e);
      c.set(x + dx, y + 5, 0xd6361e);
      c.set(x + dx, y + 7, 0xd6361e);
      c.set(x + dx, y + 6, 0xffd23f);
    }
    c.rect(x, y + 13, TILE, 2, 0xc9c4b8);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 171 marble dome
  T(171, (x, y) => domeTile(c, x, y, [0xffffff, 0xf0ede6, 0xdad6cc, 0xbdb9ae]));
  // 172 archway: a pointed opening in sandstone
  T(172, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xb5533a);
    c.rect(x, y, TILE, 2, 0xd98258);
    c.rect(x, y, 2, TILE, 0xcf6e4a);
    c.rect(x + 14, y, 2, TILE, 0x8f3f2c);
    const half = [0, 1, 2, 3, 4, 4, 4];
    for (let j = 2; j < TILE; j++) {
      const hw = j - 2 < half.length ? half[j - 2] : 4;
      if (hw === 0) {
        c.rect(x + 7, y + j, 2, 1, 0x2a1a22);
      } else {
        c.rect(x + 8 - hw - 1, y + j, hw * 2 + 2, 1, 0xd98258);
        c.rect(x + 8 - hw, y + j, hw * 2, 1, 0x2a1a22);
      }
    }
    c.rect(x + 4, y + 13, 8, 3, 0x4a3030);
    c.rect(x + 6, y + 3, 1, 1, 0x4a3030);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 173 ruin pillar
  T(173, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [2, 6, 8],
        [3, 5, 10],
        [4, 5, 10],
      ],
      0xc9b79a,
    );
    c.rect(x + 5, y + 5, 6, 8, 0xc9b79a);
    c.rect(x + 5, y + 3, 1, 10, 0xe0d2b8);
    c.rect(x + 10, y + 5, 1, 8, 0x9d8d73);
    c.rect(x + 7, y + 7, 2, 1, 0x9d8d73);
    spans(
      c,
      x,
      y,
      [
        [12, 1, 4],
        [13, 0, 5],
        [12, 11, 14],
        [13, 10, 15],
        [14, 3, 12],
      ],
      0xb5a68a,
    );
    c.set(x + 2, y + 12, 0xd8c9ac);
    c.set(x + 12, y + 12, 0xd8c9ac);
    autoOutline(c, x, y);
  });
  // 174 water channel
  T(174, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x3fa0e8);
    c.rect(x, y, TILE, 1, OUTLINE);
    c.rect(x, y + 1, TILE, 2, 0xd6c8ac);
    c.rect(x, y + 3, TILE, 1, 0x9d8d73);
    c.rect(x, y + 12, TILE, 1, 0x2a7fc8);
    c.rect(x, y + 13, TILE, 2, 0xb5a68a);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
    for (const [rx, ry] of [
      [2, 5],
      [3, 5],
      [9, 7],
      [10, 7],
      [5, 9],
      [6, 9],
      [13, 10],
      [14, 10],
    ])
      c.set(x + rx, y + ry, 0xa6dcff);
    for (const [rx, ry] of [
      [7, 4],
      [1, 8],
      [11, 5],
    ])
      c.set(x + rx, y + ry, 0x2a7fc8);
  });
  // 175 fountain
  T(175, (x, y) => {
    c.rect(x + 7, y + 4, 2, 5, 0xc9b79a);
    c.rect(x + 7, y + 4, 1, 5, 0xe0d2b8);
    for (const [sx, sy] of [
      [8, 1],
      [8, 2],
      [8, 3],
      [6, 2],
      [10, 2],
      [5, 4],
      [11, 4],
      [7, 1],
      [9, 1],
    ])
      c.set(x + sx, y + sy, sy < 3 ? W : 0xa6dcff);
    c.box(x + 1, y + 9, 14, 6, 0xc9b79a, OUTLINE);
    c.rect(x + 2, y + 10, 12, 3, 0x3fa0e8);
    c.rect(x + 2, y + 10, 12, 1, 0xa6dcff);
    c.rect(x + 3, y + 14, 10, 1, 0x9d8d73);
    autoOutline(c, x, y);
  });
  // 176 gravel path
  T(176, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xd8cfbd);
    speckle(c, x, y, 0xbfb5a1, 0.18, 176);
    speckle(c, x, y, 0xece6d8, 0.1, 177);
    speckle(c, x, y, 0xa89e8a, 0.04, 178);
  });
  // 177 dirt trail
  T(177, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x8c6a45);
    speckle(c, x, y, 0x7a5a38, 0.16, 177);
    speckle(c, x, y, 0x9d7b52, 0.12, 179);
    for (const [px, py] of [
      [3, 4],
      [11, 2],
      [7, 10],
      [13, 13],
    ]) {
      c.set(x + px, y + py, 0xb0a89c);
      c.set(x + px + 1, y + py, 0x8f8780);
    }
  });
  // 178 tall grass
  T(178, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x2f7d2b);
    for (let i = 0; i < TILE; i++) {
      const top = 2 + Math.floor(noise(i, 9, 178) * 6) + (i % 2 ? 2 : 0);
      c.rect(x + i, y + top, 1, TILE - top, i % 3 === 1 ? 0x3d9a35 : 0x4fb140);
      c.set(x + i, y + top, 0xa6ee6e);
      if (i % 2) c.set(x + i, y + top + 1, 0x7cd05a);
      c.set(x + i, y + 13 + (i % 3), 0x2a6e27);
    }
  });
  // 179 rock
  T(179, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [5, 5, 10],
        [6, 4, 11],
        [7, 3, 12],
        [8, 2, 13],
        [9, 2, 13],
        [10, 2, 13],
        [11, 3, 13],
        [12, 4, 12],
        [13, 5, 10],
      ],
      0x9a9aa6,
    );
    spans(
      c,
      x,
      y,
      [
        [5, 5, 8],
        [6, 4, 8],
        [7, 3, 6],
      ],
      0xc4c4d0,
    );
    spans(
      c,
      x,
      y,
      [
        [11, 4, 13],
        [12, 5, 12],
        [13, 6, 10],
      ],
      0x6f6f7c,
    );
    c.set(x + 9, y + 8, 0x6f6f7c);
    c.set(x + 10, y + 9, 0x6f6f7c);
    autoOutline(c, x, y);
  });
  // 180 dense trees: wrapped canopy discs
  T(180, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x14451f);
    const blobs = [
      [4, 4],
      [12, 5],
      [8, 12],
      [0, 11],
    ];
    for (const [bx, by] of blobs) wrapDisc(c, x, y, bx, by, 4, 0x1b5a28);
    for (const [bx, by] of blobs) wrapDisc(c, x, y, bx, by, 3, 0x25783a);
    for (const [bx, by] of blobs) wrapDisc(c, x, y, bx - 1, by - 1, 2, 0x3a9e48);
    for (const [bx, by] of blobs) c.set(x + ((bx - 2 + 16) % 16), y + ((by - 2 + 16) % 16), 0x7bd05a);
  });
  // 181 ledge
  T(181, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x8a7560);
    c.rect(x, y, TILE, 3, 0xc9b38f);
    c.rect(x, y + 3, TILE, 1, 0xa89272);
    c.rect(x, y + 4, TILE, 1, 0x4e3f33);
    for (const cx of [2, 7, 12]) {
      c.rect(x + cx, y + 5, 1, 6, 0x6e5b4a);
      c.set(x + cx + 1, y + 7, 0xa89272);
    }
    c.rect(x, y + 12, TILE, 3, 0x6e5b4a);
    speckle(c, x, y + 5, 0x9d8970, 0.1, 181, 7);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 182 lake water
  T(182, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x2a6fc9);
    c.rect(x, y + 5, TILE, 2, 0x2663b8);
    c.rect(x, y + 12, TILE, 2, 0x2663b8);
    for (const [rx, ry, len] of [
      [2, 2, 3],
      [10, 4, 3],
      [5, 8, 4],
      [12, 10, 3],
      [1, 13, 3],
      [8, 15, 3],
    ]) {
      c.rect(x + rx, y + ry, len, 1, 0x6fb2f0);
    }
    c.set(x + 3, y + 9, 0x4f95e0);
    c.set(x + 13, y + 7, 0x4f95e0);
  });
  // 183 boat
  T(183, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [4, 4, 11],
        [5, 2, 13],
        [6, 1, 14],
        [7, 1, 14],
        [8, 1, 14],
        [9, 1, 14],
        [10, 2, 13],
        [11, 4, 11],
      ],
      0xb5793f,
    );
    spans(
      c,
      x,
      y,
      [
        [5, 5, 10],
        [6, 3, 12],
        [7, 3, 12],
        [8, 3, 12],
        [9, 3, 12],
        [10, 5, 10],
      ],
      0xe3b57a,
    );
    c.rect(x + 6, y + 5, 1, 6, 0xb5793f);
    c.rect(x + 10, y + 5, 1, 6, 0xb5793f);
    c.set(x + 1, y + 7, 0xd6361e);
    c.set(x + 1, y + 8, 0xd6361e);
    autoOutline(c, x, y);
  });
  // 184 jetty
  T(184, (x, y) => {
    for (let r = 0; r < 4; r++) {
      const py = y + r * 4;
      c.rect(x, py, TILE, 3, r % 2 ? 0xa87a49 : 0xb98a56);
      c.rect(x, py, TILE, 1, r % 2 ? 0xb98a56 : 0xcb9d68);
      c.rect(x, py + 3, TILE, 1, 0x6e4e2e);
      c.set(x + 2, py + 1, 0x6e4e2e);
      c.set(x + 13, py + 1, 0x6e4e2e);
    }
  });
  // 185 reeds
  T(185, (x, y) => {
    for (const [rx, top, tail] of [
      [3, 3, 1],
      [6, 1, 0],
      [9, 4, 1],
      [12, 2, 0],
    ]) {
      c.rect(x + rx, y + top, 1, 15 - top, 0x4f8f3a);
      c.rect(x + rx + 1, y + top + 4, 1, 11 - top - 4, 0x3d6e2a);
      if (tail) {
        c.rect(x + rx, y + top - 1, 2, 3, 0x7a4a2a);
        c.set(x + rx, y + top - 1, 0xa86a3a);
      }
    }
    for (const [lx, ly] of [
      [4, 8],
      [5, 7],
      [10, 9],
      [11, 8],
      [7, 10],
      [8, 9],
    ])
      c.set(x + lx, y + ly, 0x6fb04a);
    c.rect(x + 2, y + 15, 12, 1, 0x3d6e2a);
  });
  // 186 ghat steps
  T(186, (x, y) => {
    for (let r = 0; r < 4; r++) {
      const py = y + r * 4;
      c.rect(x, py, TILE, 1, 0xefe3cc);
      c.rect(x, py + 1, TILE, 2, 0xd6c6a8);
      c.rect(x, py + 3, TILE, 1, 0x9d8d73);
    }
    speckle(c, x, y, 0xc4b392, 0.06, 186);
    for (const [sx, sy] of [
      [4, 5],
      [11, 9],
      [8, 1],
    ])
      c.set(x + sx, y + sy, 0xb5a68a);
  });
  // 187 temple wall
  T(187, (x, y) => {
    wall(c, x, y, 0xf3e2b8, 0xfff3d0, 0xd8c493);
    c.rect(x, y + 5, TILE, 4, 0xf08a24);
    c.rect(x, y + 5, TILE, 1, 0xffd23f);
    c.rect(x, y + 8, TILE, 1, 0xc9601a);
    for (let i = 1; i < TILE; i += 4) c.set(x + i, y + 6, 0xffd23f);
  });
  // 188 shikhara roof
  T(188, (x, y) => {
    for (let j = 0; j < TILE; j++) {
      for (let i = 0; i < TILE; i++) {
        c.set(x + i, y + j, [0xc9601a, 0xf08a24, 0xffb04a, 0xf08a24][i % 4]);
      }
    }
    for (const ry of [3, 8, 13]) {
      c.rect(x, y + ry, TILE, 1, 0xfff0c8);
      c.rect(x, y + ry + 1, TILE, 1, 0xa84f12);
    }
  });
  // 189 gold dome
  T(189, (x, y) => domeTile(c, x, y, [0xfff2a8, 0xffd23f, 0xe0a417, 0xb87b0c]));
  // 190 church wall
  T(190, (x, y) => {
    wall(c, x, y, 0xf2d98c, 0xfff0bd, 0xcfb36a);
    c.rect(x + 5, y + 2, 6, 11, 0xfff0bd);
    c.rect(x + 5, y + 2, 1, 11, 0xe0c878);
    c.rect(x + 10, y + 2, 1, 11, 0xcfb36a);
    c.rect(x + 4, y + 2, 8, 1, 0xcfb36a);
    c.rect(x + 4, y + 12, 8, 1, 0xcfb36a);
  });
  // 191 shoe stand
  T(191, (x, y) => {
    c.box(x + 1, y + 1, 14, 14, 0x4a3022, OUTLINE);
    const cols = [0xd6361e, 0x4f7cc4, W, 0xffd23f, 0x2ecc71, 0x2b2d42];
    for (let s = 0; s < 3; s++) {
      const sy = y + 2 + s * 4;
      c.rect(x + 2, sy + 3, 12, 1, 0x9a6b43);
      for (let k = 0; k < 3; k++) {
        const col = cols[(s * 2 + k) % cols.length];
        c.rect(x + 3 + k * 4, sy + 1, 3, 2, col);
        c.set(x + 3 + k * 4, sy + 1, W);
      }
    }
  });
  // 192 langar counter
  T(192, (x, y) => {
    c.box(x, y + 9, TILE, 6, 0xb8c0cc, OUTLINE);
    c.rect(x + 1, y + 10, 14, 1, 0xe4e9f0);
    c.rect(x + 2, y + 13, 12, 1, 0x8f99a8);
    c.box(x + 1, y + 3, 5, 6, 0xc7ced8, OUTLINE);
    c.rect(x + 2, y + 4, 1, 4, W);
    c.rect(x + 1, y + 2, 5, 1, OUTLINE);
    c.box(x + 8, y + 7, 6, 2, 0xe4e9f0, OUTLINE);
    c.box(x + 8, y + 5, 6, 2, 0xdfe6ee, OUTLINE);
    c.box(x + 8, y + 3, 6, 2, 0xe4e9f0, OUTLINE);
    c.set(x + 3, y + 3, 0xf08a24);
    c.set(x + 4, y + 3, 0xf08a24);
  });
  // 193 ice-cream cart
  T(193, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [0, 5, 10],
        [1, 3, 12],
        [2, 1, 14],
        [3, 1, 14],
      ],
      0xf06ba8,
    );
    for (const sx of [4, 8, 12]) c.rect(x + sx, y + 1, 2, 3, W);
    c.rect(x + 1, y + 3, 14, 1, 0xd0437f);
    c.rect(x + 7, y + 4, 2, 5, 0x6b7380);
    c.rect(x + 2, y + 9, 12, 4, 0xf4f1de);
    c.rect(x + 2, y + 9, 12, 1, W);
    c.rect(x + 2, y + 11, 12, 1, 0x57d8f0);
    c.rect(x + 0, y + 10, 2, 1, 0x6b7380);
    wheel(c, x, y, 4, 14, 1);
    wheel(c, x, y, 12, 14, 1);
    autoOutline(c, x, y);
  });
  // 194 balloons
  T(194, (x, y) => {
    for (const [bx, by, col] of [
      [4, 4, 0xe84a8a],
      [8, 2, 0xffd23f],
      [12, 4, 0x2f7fd9],
      [6, 7, 0x2ecc71],
      [10, 7, 0xd6361e],
    ]) {
      wrapDisc(c, x, y, bx, by, 2, col);
      c.set(x + bx - 1, y + by - 1, W);
    }
    autoOutline(c, x, y);
    for (const sx of [4, 6, 8, 10, 12]) {
      const sy0 = sx === 8 ? 5 : sx === 6 || sx === 10 ? 10 : 7;
      const n = 15 - sy0;
      for (let k = 0; k <= n; k++) c.set(x + Math.round(sx + (8 - sx) * (k / n)), y + sy0 + k, 0x5a5a66);
    }
  });
  // 195 picnic mat
  T(195, (x, y) => {
    for (let j = 0; j < TILE; j++) {
      for (let i = 0; i < TILE; i++) {
        c.set(x + i, y + j, (Math.floor(i / 4) + Math.floor(j / 4)) % 2 ? 0xf8f4ec : 0xd63a3a);
      }
    }
    c.rect(x, y, TILE, 1, 0xf0745e);
    speckle(c, x, y, 0xe8e2d4, 0.05, 195);
  });
  // 196 bridge pylon with cables
  T(196, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x8fa9c4);
    c.rect(x, y, TILE, 3, 0xa6bdd6);
    for (let k = 0; k < 6; k++) {
      c.set(x + 7 - k * 2, y + 2 + k * 2, 0xeef2f6);
      c.set(x + 6 - k * 2, y + 2 + k * 2, 0xeef2f6);
      c.set(x + 8 + k * 2, y + 2 + k * 2, 0xeef2f6);
      c.set(x + 9 + k * 2, y + 2 + k * 2, 0xeef2f6);
    }
    c.rect(x + 5, y, 1, TILE, OUTLINE);
    c.rect(x + 10, y, 1, TILE, OUTLINE);
    c.rect(x + 6, y, 1, TILE, W);
    c.rect(x + 7, y, 2, TILE, 0xeceff3);
    c.rect(x + 9, y, 1, TILE, 0xb5b8c0);
    for (const sy of [4, 10]) c.rect(x + 6, y + sy, 4, 1, 0xd6d9df);
  });
  // 197 bridge deck
  T(197, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x5d616d);
    speckle(c, x, y, 0x50535e, 0.1, 197);
    for (let k = 0; k < TILE; k++) {
      c.set(x + k, y + ((15 - k) % TILE), 0x50535e);
      c.set(x + k, y + ((7 - k + 16) % TILE), 0x6d717d);
    }
    c.rect(x + 2, y + 7, 8, 2, 0xf4f1de);
  });
  // 198 railing
  T(198, (x, y) => {
    c.rect(x, y + 5, TILE, 1, OUTLINE);
    c.rect(x, y + 6, TILE, 2, 0xdde3ea);
    c.rect(x, y + 6, TILE, 1, W);
    c.rect(x, y + 8, TILE, 1, OUTLINE);
    for (const bx of [1, 5, 9, 13]) {
      c.rect(x + bx, y + 9, 2, 6, 0x8d99ae);
      c.rect(x + bx, y + 9, 1, 6, 0xc7ced8);
      c.rect(x + bx, y + 15, 2, 1, OUTLINE);
    }
    c.rect(x, y + 12, TILE, 1, 0x6b7380);
  });
  // 199 eternal flame
  T(199, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [1, 8, 8],
        [2, 7, 8],
        [3, 7, 9],
        [4, 6, 9],
        [5, 6, 10],
        [6, 6, 10],
        [7, 7, 9],
      ],
      0xff7a1a,
    );
    spans(
      c,
      x,
      y,
      [
        [3, 8, 8],
        [4, 7, 8],
        [5, 7, 9],
        [6, 7, 9],
      ],
      0xffc933,
    );
    spans(
      c,
      x,
      y,
      [
        [5, 8, 8],
        [6, 8, 8],
      ],
      0xfff3a0,
    );
    c.box(x + 5, y + 8, 6, 2, 0x4a4a56, OUTLINE);
    c.box(x + 3, y + 9, 10, 6, 0x2b2b33, OUTLINE);
    c.rect(x + 4, y + 10, 8, 1, 0x4a4a56);
    c.rect(x + 4, y + 13, 8, 1, 0x1a1a20);
    autoOutline(c, x, y);
  });
  // 200 zone gate: an open stone arch
  T(200, (x, y) => {
    c.rect(x + 8, y, 1, 4, 0x6b4a2b);
    spans(
      c,
      x,
      y,
      [
        [0, 9, 12],
        [1, 9, 11],
        [2, 9, 10],
      ],
      0xf08a24,
    );
    c.rect(x, y + 3, TILE, 4, 0xc9b79a);
    c.rect(x, y + 3, TILE, 1, 0xe0d2b8);
    c.rect(x, y + 6, TILE, 1, 0x9d8d73);
    c.rect(x + 1, y + 7, 4, 9, 0xc9b79a);
    c.rect(x + 11, y + 7, 4, 9, 0xc9b79a);
    c.rect(x + 1, y + 7, 1, 9, 0xe0d2b8);
    c.rect(x + 11, y + 7, 1, 9, 0xe0d2b8);
    c.rect(x + 4, y + 7, 1, 9, 0x9d8d73);
    c.rect(x + 14, y + 7, 1, 9, 0x9d8d73);
    c.set(x + 5, y + 7, 0xc9b79a);
    c.set(x + 10, y + 7, 0xc9b79a);
    c.set(x + 5, y + 8, 0x9d8d73);
    c.set(x + 10, y + 8, 0x9d8d73);
    c.rect(x + 1, y + 14, 4, 1, 0x9d8d73);
    c.rect(x + 11, y + 14, 4, 1, 0x9d8d73);
    autoOutline(c, x, y);
  });
  // 201 hedge
  T(201, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x2f8f3a);
    speckle(c, x, y, 0x3fae4a, 0.22, 201);
    speckle(c, x, y, 0x24702e, 0.16, 202);
    c.rect(x, y, TILE, 2, 0x5cd060);
    speckle(c, x, y, 0x7be07a, 0.1, 203, 2);
    c.rect(x, y + 13, TILE, 2, 0x1b5a28);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 202 lawn
  T(202, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x66cc4e);
    c.rect(x, y + 8, TILE, 8, 0x58b840);
    speckle(c, x, y, 0x4aa83a, 0.06, 202);
    speckle(c, x, y, 0x86de66, 0.05, 203);
  });
  // 203 statue: an elephant on a plinth
  T(203, (x, y) => {
    c.rect(x + 5, y + 3, 8, 6, 0xa6a196);
    c.rect(x + 3, y + 2, 4, 6, 0xa6a196);
    c.rect(x + 2, y + 7, 2, 3, 0xa6a196);
    c.rect(x + 5, y + 8, 2, 2, 0x8d887c);
    c.rect(x + 11, y + 8, 2, 2, 0x8d887c);
    c.rect(x + 4, y + 3, 3, 1, 0xd0ccc0);
    c.rect(x + 6, y + 3, 6, 1, 0xd0ccc0);
    c.set(x + 3, y + 4, OUTLINE);
    c.set(x + 3, y + 9, W);
    c.rect(x + 4, y + 5, 2, 2, 0x8d887c);
    c.rect(x + 13, y + 4, 1, 2, 0x8d887c);
    c.box(x + 1, y + 10, 14, 5, 0xb8b2a6, OUTLINE);
    c.rect(x + 2, y + 11, 12, 1, 0xd8d2c6);
    c.rect(x + 2, y + 13, 12, 1, 0x8d887c);
    autoOutline(c, x, y);
  });
  // 204 sandstone floor
  T(204, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xd4875a);
    speckle(c, x, y, 0xc27650, 0.1, 204);
    speckle(c, x, y, 0xe39a6e, 0.08, 205);
    c.rect(x, y, TILE, 1, 0xe39a6e);
    c.rect(x, y + 8, TILE, 1, 0xe39a6e);
    c.rect(x, y + 7, TILE, 1, 0xa65a3a);
    c.rect(x, y + 15, TILE, 1, 0xa65a3a);
    c.rect(x + 3, y, 1, 8, 0xa65a3a);
    c.rect(x + 11, y + 8, 1, 8, 0xa65a3a);
  });
}

// Street booths (ids 268-271).
// Mother Dairy-style milk booth: an original design (green kiosk, white band, a milk drop), not the real logo.
function boothTiles(c, at) {
  const GREEN = 0x1f8a4c;
  const DARK = 0x13603a;
  const W = 0xffffff;
  // 268 milk booth, left: green kiosk wall with a white band and a milk-drop badge (overlay, collides).
  {
    const [x, y] = at(268);
    c.box(x, y + 1, TILE, TILE - 1, GREEN, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 2, DARK);
    c.rect(x + 1, y + 5, TILE - 2, 4, W);
    // The drop: white on a green disc, sitting on the band.
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 7; i++) if (Math.hypot(i - 3, j - 3) <= 3.2) c.set(x + 5 + i, y + 4 + j, GREEN);
    c.set(x + 8, y + 5, W);
    c.rect(x + 7, y + 6, 3, 1, W);
    c.rect(x + 6, y + 7, 5, 2, W);
    c.rect(x + 7, y + 9, 3, 1, W);
    c.rect(x + 1, y + 12, TILE - 2, 1, DARK);
  }
  // 269 milk booth, right: the counter window with milk pouches, dahi cups and an ice-cream freezer.
  {
    const [x, y] = at(269);
    c.box(x, y + 1, TILE, TILE - 1, GREEN, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 2, DARK);
    c.box(x + 2, y + 5, 12, 6, 0x2b2d42, OUTLINE);
    for (let i = 0; i < 4; i++) {
      c.rect(x + 3 + i * 3, y + 6, 2, 3, W);
      c.set(x + 3 + i * 3, y + 6, 0x57b8ff);
    }
    c.rect(x + 3, y + 9, 10, 1, 0xf4d35e);
    c.box(x + 1, y + 11, 14, 4, W, OUTLINE);
    c.rect(x + 3, y + 12, 4, 1, 0xd62828);
    c.rect(x + 9, y + 12, 4, 1, 0x57b8ff);
  }
  // 270 medical store, left: white kiosk with a green cross sign (overlay, collides).
  {
    const [x, y] = at(270);
    c.box(x, y + 1, TILE, TILE - 1, 0xf4f1de, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 1, 0xc9c3a8);
    c.rect(x + 6, y + 3, 4, 10, 0x2ecc71);
    c.rect(x + 3, y + 6, 10, 4, 0x2ecc71);
    c.rect(x + 7, y + 4, 2, 8, W);
    c.rect(x + 4, y + 7, 8, 2, W);
    c.rect(x + 1, y + 14, TILE - 2, 1, 0xc9c3a8);
  }
  // 271 medical store, right: a glass counter with strips and bottles.
  {
    const [x, y] = at(271);
    c.box(x, y + 1, TILE, TILE - 1, 0xf4f1de, OUTLINE);
    c.box(x + 1, y + 3, 14, 5, 0xbfe3f0, OUTLINE);
    const meds = [0xd62828, 0x2f8cff, 0xffd23f, 0x9b5de5, 0x2ecc71];
    for (let i = 0; i < 5; i++) c.rect(x + 2 + i * 3, y + 4, 2, 3, meds[i]);
    c.box(x + 1, y + 9, 14, 5, 0xbfe3f0, OUTLINE);
    for (let i = 0; i < 4; i++) c.rect(x + 3 + i * 3, y + 10, 2, 3, meds[(i + 2) % 5]);
  }
}

// Seasons, festivals and street events (ids 320-351). Ids 288-319 belong to other work and stay blank here.
function disc(c, x, y, cx, cy, r, hex) {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + 1) c.set(x + cx + dx, y + cy + dy, hex);
}

// A wooden hand cart: a box on two wheels, with the goods on top drawn by the caller.
function handCart(c, x, y, body) {
  c.box(x + 1, y + 8, 14, 5, body, OUTLINE);
  c.rect(x + 2, y + 9, 12, 1, 0xffffff);
  wheel(c, x, y, 4, 13, 2);
  wheel(c, x, y, 12, 13, 2);
}

function seasonTiles(c, at) {
  // 320 puddle: a flat blue-grey pool on the road (walkable overlay).
  {
    const [x, y] = at(320);
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -7; dx <= 7; dx++)
        if ((dx * dx) / 49 + (dy * dy) / 16 <= 1) c.set(x + 8 + dx, y + 8 + dy, dy < -1 ? 0x8fb3c9 : 0x6d94ad);
    c.rect(x + 4, y + 6, 4, 1, 0xd8ecf5);
    c.rect(x + 10, y + 9, 2, 1, 0xd8ecf5);
  }
  // 321 puddle with ripples from the rain.
  {
    const [x, y] = at(321);
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -7; dx <= 7; dx++)
        if ((dx * dx) / 49 + (dy * dy) / 16 <= 1) c.set(x + 8 + dx, y + 8 + dy, 0x6d94ad);
    for (const [cx, cy] of [
      [5, 7],
      [11, 9],
    ]) {
      c.set(x + cx - 2, y + cy, 0xd8ecf5);
      c.set(x + cx + 2, y + cy, 0xd8ecf5);
      c.set(x + cx, y + cy - 1, 0xd8ecf5);
      c.set(x + cx, y + cy + 1, 0xd8ecf5);
    }
  }
  // 322 bonfire: crossed logs and a three-tone flame.
  {
    const [x, y] = at(322);
    c.box(x + 2, y + 12, 12, 3, 0x7a4a2a, OUTLINE);
    c.rect(x + 4, y + 11, 8, 1, 0x5c3820);
    disc(c, x, y, 8, 8, 4, 0xe85d04);
    disc(c, x, y, 8, 9, 3, 0xfaa307);
    disc(c, x, y, 8, 10, 1, 0xffe066);
    c.set(x + 8, y + 3, 0xe85d04);
    c.set(x + 6, y + 4, 0xfaa307);
  }
  // 323 moongphali cart: a mound of peanuts round a smoking clay pot.
  {
    const [x, y] = at(323);
    handCart(c, x, y, 0x8d5a2b);
    for (let i = 0; i < 6; i++) c.rect(x + 2 + i * 2, y + 6 + (i % 2), 2, 2, 0xc8955b);
    c.box(x + 6, y + 4, 4, 4, 0x9c3b1b, OUTLINE);
    c.set(x + 7, y + 2, 0xd9d9d9);
    c.set(x + 8, y + 1, 0xd9d9d9);
  }
  // 324 gola cart: an ice block, coloured syrup bottles, a striped umbrella pole.
  {
    const [x, y] = at(324);
    handCart(c, x, y, 0x2a9d8f);
    c.box(x + 2, y + 4, 5, 4, 0xe0f7ff, OUTLINE);
    for (const [i, col] of [0xe63946, 0xffb703, 0x8338ec].entries()) c.box(x + 8 + i * 2, y + 3, 2, 5, col, OUTLINE);
  }
  // 325 bhutta cart: corn on coals under a big umbrella.
  {
    const [x, y] = at(325);
    handCart(c, x, y, 0x6b4f3a);
    for (let i = 0; i < 16; i++)
      c.rect(x + i, y + 1 + Math.round(Math.abs(i - 8) / 3), 1, 2, i % 4 < 2 ? 0x264653 : 0xe9c46a);
    c.rect(x + 8, y + 3, 1, 5, OUTLINE);
    c.rect(x + 2, y + 7, 12, 1, 0xd62828);
    for (let i = 0; i < 3; i++) c.box(x + 3 + i * 4, y + 6, 3, 2, 0xf4d35e, OUTLINE);
  }
  // 326 flower basket: marigolds and white gajre in a round basket.
  {
    const [x, y] = at(326);
    c.box(x + 2, y + 9, 12, 6, 0xb08968, OUTLINE);
    for (let i = 0; i < 5; i++) disc(c, x, y, 4 + i * 2, 8 - (i % 2), 1, i % 2 ? 0xf8f9fa : 0xf77f00);
    c.rect(x + 3, y + 11, 10, 1, 0x7f5539);
  }
  // 327 shakarkandi cart: a coal angithi with sweet potatoes on top.
  {
    const [x, y] = at(327);
    handCart(c, x, y, 0x495057);
    c.box(x + 3, y + 5, 10, 3, 0x343a40, OUTLINE);
    c.rect(x + 4, y + 6, 8, 1, 0xe85d04);
    for (let i = 0; i < 3; i++) c.box(x + 3 + i * 3, y + 3, 3, 2, 0x9d4e5d, OUTLINE);
  }
  // 328 kite: a diamond patang with a tail.
  {
    const [x, y] = at(328);
    for (let d = 0; d <= 5; d++) {
      c.rect(x + 8 - d, y + 1 + d, d * 2 + 1, 1, d < 3 ? 0xef476f : 0xffd166);
      c.rect(x + 8 - (5 - d), y + 7 + d, (5 - d) * 2 + 1, 1, d < 3 ? 0x118ab2 : 0x06d6a0);
    }
    c.rect(x + 8, y + 1, 1, 12, OUTLINE);
    c.set(x + 9, y + 13, 0xef476f);
    c.set(x + 10, y + 14, 0xffd166);
    c.set(x + 11, y + 15, 0xef476f);
  }
  // 329 string lights: a sagging wire of coloured bulbs.
  {
    const [x, y] = at(329);
    const cols = [0xffd166, 0xef476f, 0x06d6a0, 0x4cc9f0];
    for (let i = 0; i < TILE; i++) {
      const sag = Math.round(Math.sin((i / TILE) * Math.PI) * 3);
      c.set(x + i, y + 3 + sag, OUTLINE);
      if (i % 4 === 2) disc(c, x, y, i, 5 + sag, 1, cols[(i >> 2) % 4]);
    }
  }
  // 330 rangoli with diyas: a round pattern of colour and four little lamps.
  {
    const [x, y] = at(330);
    disc(c, x, y, 8, 8, 6, 0xef476f);
    disc(c, x, y, 8, 8, 4, 0xffd166);
    disc(c, x, y, 8, 8, 2, 0x06d6a0);
    c.set(x + 8, y + 8, 0xffffff);
    for (const [cx, cy] of [
      [8, 1],
      [1, 8],
      [15, 8],
      [8, 15],
    ]) {
      c.rect(x + cx - 1, y + cy, 3, 1, 0x9c3b1b);
      c.set(x + cx, y + cy - 1, 0xffd166);
    }
  }
  // 331 marigold garland: orange and yellow flowers strung in a dip.
  {
    const [x, y] = at(331);
    for (let i = 0; i < TILE; i += 2) {
      const sag = Math.round(Math.sin((i / TILE) * Math.PI) * 4);
      disc(c, x, y, i + 1, 3 + sag, 1, (i >> 1) % 2 ? 0xffb703 : 0xf77f00);
    }
    c.rect(x + 7, y + 8, 2, 4, 0x2d6a4f);
  }
  // 332 colour splash: Holi gulal in three blobs (walkable overlay).
  {
    const [x, y] = at(332);
    disc(c, x, y, 5, 6, 3, 0xff4d9d);
    disc(c, x, y, 11, 9, 3, 0x3a86ff);
    disc(c, x, y, 6, 12, 2, 0x70e000);
    c.set(x + 13, y + 3, 0xffd60a);
    c.set(x + 2, y + 14, 0xff4d9d);
  }
  // 333 pandal: a tall cloth gate with a red-and-white arch and a lamp.
  {
    const [x, y] = at(333);
    c.box(x + 1, y + 2, 14, 14, 0xfff1e6, OUTLINE);
    for (let i = 1; i < 15; i++) c.set(x + i, y + 3 + Math.round(Math.abs(i - 8) / 2), 0xd00000);
    c.rect(x + 5, y + 8, 6, 8, 0xd00000);
    c.rect(x + 6, y + 9, 4, 7, 0xffba08);
    disc(c, x, y, 8, 5, 1, 0xffd166);
  }
  // 334 Ravan's head: a crowned face with a moustache, painted bright.
  {
    const [x, y] = at(334);
    c.box(x + 3, y + 4, 10, 12, 0x2d6a4f, OUTLINE);
    for (let i = 0; i < 5; i++) c.rect(x + 3 + i * 2, y + 1 + (i % 2), 2, 3, 0xffd166);
    c.rect(x + 5, y + 7, 2, 2, 0xffffff);
    c.rect(x + 9, y + 7, 2, 2, 0xffffff);
    c.set(x + 6, y + 8, OUTLINE);
    c.set(x + 10, y + 8, OUTLINE);
    c.rect(x + 5, y + 11, 6, 1, OUTLINE);
    c.set(x + 4, y + 10, OUTLINE);
    c.set(x + 11, y + 10, OUTLINE);
  }
  // 335 Ravan's body: a red robe on a bamboo frame.
  {
    const [x, y] = at(335);
    c.box(x + 2, y, 12, 12, 0xc1121f, OUTLINE);
    c.rect(x + 3, y + 3, 10, 1, 0xffd166);
    c.rect(x + 3, y + 8, 10, 1, 0xffd166);
    c.rect(x + 4, y + 12, 1, 4, 0xa98467);
    c.rect(x + 11, y + 12, 1, 4, 0xa98467);
  }
  // 336 star lantern: a five-point paper star with a glow.
  {
    const [x, y] = at(336);
    c.rect(x + 8, y, 1, 3, OUTLINE);
    disc(c, x, y, 8, 8, 3, 0xffd60a);
    c.rect(x + 3, y + 7, 11, 2, 0xffd60a);
    c.rect(x + 7, y + 3, 3, 11, 0xffd60a);
    c.set(x + 8, y + 8, 0xffffff);
    c.rect(x + 6, y + 14, 5, 1, 0xd00000);
  }
  // 337 tricolour bunting: saffron, white and green flags on a string.
  {
    const [x, y] = at(337);
    c.rect(x, y + 2, TILE, 1, OUTLINE);
    const cols = [0xff9933, 0xffffff, 0x138808];
    for (let i = 0; i < 4; i++) {
      const col = cols[i % 3];
      for (let d = 0; d < 5; d++) c.rect(x + i * 4 + Math.floor(d / 2), y + 3 + d, 4 - d, 1, col);
    }
  }
  // 338 Eid lantern: a green fanoos with a crescent on top.
  {
    const [x, y] = at(338);
    c.rect(x + 8, y, 1, 2, OUTLINE);
    c.set(x + 7, y + 2, 0xffd166);
    c.set(x + 6, y + 3, 0xffd166);
    c.set(x + 7, y + 4, 0xffd166);
    c.box(x + 5, y + 5, 7, 8, 0x2a9d8f, OUTLINE);
    c.rect(x + 7, y + 7, 3, 4, 0xffd166);
    c.rect(x + 6, y + 13, 5, 1, OUTLINE);
  }
  // 339 ghat step: stone steps into the water, with a soop of fruit and a diya.
  {
    const [x, y] = at(339);
    c.rect(x, y, TILE, 6, 0xc9b79c);
    c.rect(x, y + 5, TILE, 1, 0x9c8b70);
    c.rect(x, y + 6, TILE, 10, 0x4f8fba);
    c.rect(x + 2, y + 9, 4, 1, 0x9ccde8);
    c.rect(x + 9, y + 12, 5, 1, 0x9ccde8);
    c.box(x + 4, y + 1, 8, 4, 0xd4a373, OUTLINE);
    c.set(x + 6, y + 2, 0xe63946);
    c.set(x + 8, y + 2, 0xffb703);
    c.set(x + 10, y + 2, 0x70e000);
    c.set(x + 13, y + 2, 0xffd166);
  }
  // 340-341 big screen: a dark screen on a stand, a pitch on the left, the score on the right.
  for (const [id, left] of [
    [340, true],
    [341, false],
  ]) {
    const [x, y] = at(id);
    c.rect(x, y + 1, TILE, 11, OUTLINE);
    c.rect(left ? x + 1 : x, y + 2, 15, 9, 0x1b4332);
    c.rect(left ? x + 2 : x + 12, y + 12, 1, 4, 0x6c757d);
    if (left) {
      c.rect(x + 6, y + 4, 4, 6, 0xb7a57a);
      c.set(x + 8, y + 5, 0xffffff);
    } else {
      c.rect(x + 2, y + 4, 9, 2, 0x0077b6);
      c.rect(x + 3, y + 7, 2, 2, 0xffffff);
      c.rect(x + 6, y + 7, 2, 2, 0xffffff);
      c.rect(x + 9, y + 7, 2, 2, 0xffffff);
    }
  }
  // 342 dharna banner: white cloth with lines of writing on two poles.
  {
    const [x, y] = at(342);
    c.rect(x + 1, y + 1, 1, 15, 0x8d6e63);
    c.rect(x + 14, y + 1, 1, 15, 0x8d6e63);
    c.box(x + 2, y + 2, 12, 7, 0xfefae0, OUTLINE);
    c.rect(x + 4, y + 4, 8, 1, 0x1d3557);
    c.rect(x + 4, y + 6, 6, 1, 0xe63946);
    c.rect(x + 1, y + 13, 14, 2, 0x588157);
  }
  // 343 magic table: a draped table, a top hat and a wand.
  {
    const [x, y] = at(343);
    c.box(x + 2, y + 8, 12, 7, 0x7b2cbf, OUTLINE);
    c.rect(x + 3, y + 9, 10, 1, 0xffd166);
    c.box(x + 5, y + 3, 6, 5, 0x212529, OUTLINE);
    c.rect(x + 4, y + 7, 8, 1, OUTLINE);
    c.rect(x + 6, y + 5, 4, 1, 0xd00000);
    c.rect(x + 12, y + 2, 1, 6, OUTLINE);
    c.set(x + 12, y + 2, 0xffffff);
  }
  // 344 ghodi: a white mare in a red and gold saddle cloth, facing left.
  {
    const [x, y] = at(344);
    c.box(x + 3, y + 6, 11, 5, 0xf8f9fa, OUTLINE);
    c.box(x + 1, y + 2, 4, 6, 0xf8f9fa, OUTLINE);
    c.set(x + 2, y + 4, OUTLINE);
    c.rect(x + 6, y + 6, 6, 4, 0xc1121f);
    c.rect(x + 6, y + 9, 6, 1, 0xffd166);
    for (const lx of [4, 6, 10, 12]) c.rect(x + lx, y + 11, 1, 4, OUTLINE);
    c.rect(x + 14, y + 7, 1, 4, 0xadb5bd);
    c.set(x + 3, y + 1, 0xffd166);
  }
  // 345 band baaja: a big drum and a brass trumpet.
  {
    const [x, y] = at(345);
    c.box(x + 1, y + 6, 8, 9, 0xd00000, OUTLINE);
    c.rect(x + 2, y + 7, 6, 1, 0xffd166);
    c.rect(x + 2, y + 13, 6, 1, 0xffd166);
    for (let i = 0; i < 6; i++) c.set(x + 2 + i, y + 8 + (i % 2) * 4, 0xffffff);
    c.rect(x + 9, y + 5, 5, 1, 0xe9c46a);
    disc(c, x, y, 14, 5, 1, 0xe9c46a);
    c.rect(x + 10, y + 4, 1, 3, 0xb08968);
  }
  // 346-347 convoy car: a long white SUV with tinted windows and a little flag.
  for (const [id, front] of [
    [346, true],
    [347, false],
  ]) {
    const [x, y] = at(id);
    c.box(front ? x + 1 : x, y + 6, 15, 7, 0xf8f9fa, OUTLINE);
    c.rect(front ? x + 3 : x, y + 3, front ? 13 : 13, 4, OUTLINE);
    c.rect(front ? x + 4 : x + 1, y + 4, 11, 2, 0x343a40);
    wheel(c, x, y, front ? 5 : 11, 13, 2);
    if (front) {
      c.rect(x + 2, y + 1, 1, 6, OUTLINE);
      c.rect(x + 3, y + 1, 3, 1, 0xff9933);
      c.rect(x + 3, y + 2, 3, 1, 0xffffff);
      c.rect(x + 3, y + 3, 3, 1, 0x138808);
      c.set(x + 1, y + 9, 0xffd166);
    } else c.set(x + 15, y + 9, 0xe63946);
  }
  // 348 kirtan flag: a saffron pennant on a tall pole, with a little dholak below.
  {
    const [x, y] = at(348);
    c.rect(x + 4, y, 1, 16, 0x8d6e63);
    for (let d = 0; d < 6; d++) c.rect(x + 5, y + 1 + d, 9 - d * 1.5, 1, 0xff9f1c);
    c.box(x + 7, y + 11, 7, 4, 0xbc6c25, OUTLINE);
    c.rect(x + 8, y + 12, 5, 1, 0xfefae0);
  }
  // 349 barricade: a red-and-white striped police barrier (collides).
  {
    const [x, y] = at(349);
    c.box(x, y + 5, TILE, 5, 0xffffff, OUTLINE);
    for (let i = 1; i < 15; i++) if (Math.floor(i / 3) % 2) c.rect(x + i, y + 6, 1, 3, 0xd00000);
    c.rect(x + 2, y + 10, 1, 5, OUTLINE);
    c.rect(x + 13, y + 10, 1, 5, OUTLINE);
    c.rect(x + 1, y + 14, 3, 1, OUTLINE);
    c.rect(x + 12, y + 14, 3, 1, OUTLINE);
  }
  // 350 festival stall: a marigold-hung canopy over a table of sweets.
  {
    const [x, y] = at(350);
    awning(c, x, y, 0xf77f00, 0xffd166);
    for (let i = 0; i < 8; i++) c.set(x + 1 + i * 2, y + 8, i % 2 ? 0xffb703 : 0xe85d04);
    c.box(x, y + 10, TILE, 6, 0xa9774a, OUTLINE);
    for (let i = 0; i < 4; i++) c.box(x + 1 + i * 4, y + 8, 3, 3, [0xf8f9fa, 0xffd6e0, 0xb5e48c, 0xffe066][i], OUTLINE);
  }
  // 351 angithi with a chai kettle: a coal stove glowing under a dented kettle.
  {
    const [x, y] = at(351);
    c.box(x + 3, y + 9, 10, 6, 0x6c757d, OUTLINE);
    c.rect(x + 4, y + 10, 8, 2, 0xe85d04);
    c.set(x + 6, y + 10, 0xffd166);
    c.box(x + 5, y + 4, 6, 5, 0xadb5bd, OUTLINE);
    c.rect(x + 11, y + 5, 2, 1, 0xadb5bd);
    c.rect(x + 7, y + 3, 2, 1, OUTLINE);
    c.set(x + 6, y + 1, 0xe9ecef);
    c.set(x + 7, y, 0xe9ecef);
  }
}

// Mall shop and cinema tiles (ids 288-319): racks, shelves, counters, trial rooms, the dark hall and its seats.
function mallShopTiles(c, at) {
  const W = 0xffffff;
  const shirts = [0xef476f, 0x118ab2, 0xffd166, 0x06d6a0, 0x9b5de5, 0xf4f1de];
  // 288 clothes rack: a chrome rail with shirts hanging (collides).
  {
    const [x, y] = at(288);
    c.rect(x + 1, y + 2, 14, 1, 0xb8bfcc);
    c.rect(x + 1, y + 2, 1, 13, 0x8d99ae);
    c.rect(x + 14, y + 2, 1, 13, 0x8d99ae);
    for (let i = 0; i < 5; i++) c.box(x + 2 + i * 2 + (i > 2 ? 1 : 0), y + 3, 3, 8, shirts[i], OUTLINE);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 289 shoe wall: three shelves of pairs (collides).
  {
    const [x, y] = at(289);
    c.box(x, y, TILE, TILE, 0xf4f1de, OUTLINE);
    for (let r = 0; r < 3; r++) {
      c.rect(x + 1, y + 5 + r * 5, 14, 1, 0x8d6e4f);
      for (let k = 0; k < 3; k++) c.rect(x + 2 + k * 5, y + 3 + r * 5, 3, 2, shirts[(r + k) % shirts.length]);
    }
  }
  // 290 gadget table: a white display table with phones and a laptop (collides).
  {
    const [x, y] = at(290);
    c.box(x, y + 5, TILE, 8, 0xe9ecef, OUTLINE);
    c.rect(x + 2, y + 6, 6, 4, 0x2b2d42);
    c.rect(x + 3, y + 7, 4, 2, 0x4cc9f0);
    for (let k = 0; k < 2; k++) c.box(x + 9 + k * 3, y + 6, 2, 4, 0x1b1b2f, 0x8d99ae);
    c.rect(x + 2, y + 13, 2, 3, OUTLINE);
    c.rect(x + 12, y + 13, 2, 3, OUTLINE);
  }
  // 291 beauty counter: a glass case of lipsticks and bottles, lit from below (collides).
  {
    const [x, y] = at(291);
    c.box(x, y + 4, TILE, 12, 0xffe5ec, OUTLINE);
    c.rect(x + 1, y + 5, 14, 4, 0xd8f3ff);
    const tubes = [0xd00000, 0xff477e, 0x9d0208, 0xffb3c6, 0x6a040f];
    for (let k = 0; k < 5; k++) c.rect(x + 2 + k * 3, y + 5, 1, 3, tubes[k]);
    c.rect(x + 1, y + 12, 14, 1, 0xff8fab);
  }
  // 292 bookshelf: tall, with colourful spines (collides).
  {
    const [x, y] = at(292);
    c.box(x, y, TILE, TILE, 0x7f5539, OUTLINE);
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 6; k++) c.rect(x + 2 + k * 2, y + 1 + r * 5, 1, 4, shirts[(r * 2 + k) % shirts.length]);
      c.rect(x + 1, y + 5 + r * 5, 14, 1, 0x582f0e);
    }
  }
  // 293 trial room: a booth with a drawn curtain (collides).
  {
    const [x, y] = at(293);
    c.box(x, y, TILE, TILE, 0xdee2e6, OUTLINE);
    c.rect(x + 2, y + 2, 12, 14, 0x8338ec);
    for (let k = 0; k < 4; k++) c.rect(x + 3 + k * 3, y + 2, 1, 14, 0x6a1fd0);
    c.rect(x + 1, y + 1, 14, 1, 0xb8bfcc);
  }
  // 294 till: a white checkout counter with a card machine and a bag (collides).
  {
    const [x, y] = at(294);
    c.box(x, y + 5, TILE, 11, 0xf8f9fa, OUTLINE);
    c.rect(x, y + 5, TILE, 2, 0x2b2d42);
    c.box(x + 2, y + 2, 4, 4, 0x2b2d42, OUTLINE);
    c.rect(x + 3, y + 3, 2, 1, 0x06d6a0);
    c.box(x + 10, y + 1, 4, 5, 0xffd166, OUTLINE);
  }
  // 295 shop floor, light wood planks. 296 shop floor, glossy white.
  {
    const [x, y] = at(295);
    c.rect(x, y, TILE, TILE, 0xe3c9a0);
    for (let r = 0; r < 4; r++) c.rect(x, y + r * 4 + 3, TILE, 1, 0xc9a97c);
    c.rect(x + 5, y, 1, 4, 0xc9a97c);
    c.rect(x + 11, y + 4, 1, 4, 0xc9a97c);
    c.rect(x + 3, y + 8, 1, 4, 0xc9a97c);
    c.rect(x + 9, y + 12, 1, 4, 0xc9a97c);
  }
  {
    const [x, y] = at(296);
    c.rect(x, y, TILE, TILE, 0xf8f9fa);
    c.rect(x, y + 15, TILE, 1, 0xe2e5e9);
    c.rect(x + 15, y, 1, TILE, 0xe2e5e9);
    for (let i = 0; i < 4; i++) c.set(x + 3 + i, y + 6 - i, W);
  }
  // 297 cinema carpet: deep maroon with a small gold pattern.
  {
    const [x, y] = at(297);
    c.rect(x, y, TILE, TILE, 0x3c0d1a);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) c.set(x + 2 + i * 4, y + 2 + j * 4, 0x9a7b1c);
  }
  // 298 cinema seat (red, seen from behind), 299 the same with someone in it, 300 a recliner.
  for (const [id, head] of [
    [298, false],
    [299, true],
  ]) {
    const [x, y] = at(id);
    c.rect(x, y, TILE, TILE, 0x3c0d1a);
    c.box(x + 2, y + 3, 12, 10, 0xc1121f, OUTLINE);
    c.rect(x + 3, y + 4, 10, 2, 0xe63946);
    c.rect(x + 1, y + 8, 1, 6, 0x22040c);
    c.rect(x + 14, y + 8, 1, 6, 0x22040c);
    if (head) {
      c.box(x + 5, y, 6, 6, 0x2b2d42, OUTLINE);
      c.rect(x + 6, y + 1, 4, 1, 0x495057);
    }
  }
  {
    const [x, y] = at(300);
    c.rect(x, y, TILE, TILE, 0x3c0d1a);
    c.box(x + 1, y + 2, 14, 12, 0x6a040f, OUTLINE);
    c.rect(x + 2, y + 3, 12, 3, 0x9d0208);
    c.rect(x + 1, y + 7, 2, 7, 0x3a0510);
    c.rect(x + 13, y + 7, 2, 7, 0x3a0510);
    c.rect(x + 5, y + 14, 6, 1, 0xc9a227);
  }
  // 301 screen: silver-white, glowing at the edges (collides).
  {
    const [x, y] = at(301);
    c.rect(x, y, TILE, TILE, 0x10101a);
    c.rect(x, y + 2, TILE, 12, 0xe9f1f7);
    c.rect(x, y + 2, TILE, 1, 0xbfd7ea);
    c.rect(x, y + 13, TILE, 1, 0xbfd7ea);
  }
  // 302 hall wall: dark padded acoustic panels (collides).
  {
    const [x, y] = at(302);
    c.rect(x, y, TILE, TILE, 0x1b1b2f);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) c.box(x + 1 + i * 8, y + 1 + j * 8, 6, 6, 0x2a2a44, 0x141424);
  }
  // 303 EXIT sign, glowing green over the hall's door (collides).
  {
    const [x, y] = at(303);
    c.rect(x, y, TILE, TILE, 0x1b1b2f);
    c.box(x + 1, y + 4, 14, 7, 0x06d6a0, 0x047857);
    c.rect(x + 3, y + 6, 10, 1, W);
    c.rect(x + 3, y + 8, 6, 1, W);
  }
  // 304 aisle step: dark floor with a small step light.
  {
    const [x, y] = at(304);
    c.rect(x, y, TILE, TILE, 0x241016);
    c.rect(x, y + 14, TILE, 2, 0x140a0d);
    c.rect(x + 6, y + 13, 4, 1, 0xffd166);
  }
  // 305 popcorn machine: a glass box full of popcorn (collides).
  {
    const [x, y] = at(305);
    c.box(x + 1, y, 14, 4, 0xd00000, OUTLINE);
    c.rect(x + 3, y + 1, 10, 2, 0xffd166);
    c.box(x + 1, y + 4, 14, 9, 0xd8f3ff, OUTLINE);
    c.rect(x + 2, y + 7, 12, 5, 0xfff3b0);
    for (let k = 0; k < 6; k++) c.set(x + 3 + k * 2, y + 6 + (k % 2), 0xffe066);
    c.box(x + 1, y + 13, 14, 3, 0xd00000, OUTLINE);
  }
  // 306 candy counter: a glass counter of combos with a menu strip (collides).
  {
    const [x, y] = at(306);
    c.box(x, y + 4, TILE, 12, 0x2b2d42, OUTLINE);
    c.rect(x, y, TILE, 4, 0xffd166);
    c.rect(x + 2, y + 1, 3, 2, 0xd00000);
    c.rect(x + 7, y + 1, 3, 2, 0x118ab2);
    c.rect(x + 1, y + 6, 14, 4, 0xd8f3ff);
    c.rect(x + 3, y + 7, 2, 2, 0xffd166);
    c.rect(x + 8, y + 7, 2, 2, 0xef476f);
  }
  // 307 showtime board: a black digital board with amber rows (collides).
  {
    const [x, y] = at(307);
    c.box(x, y + 1, TILE, 13, 0x0b0b12, 0x495057);
    for (let r = 0; r < 4; r++) {
      c.rect(x + 2, y + 3 + r * 3, 6, 1, 0xffb703);
      c.rect(x + 10, y + 3 + r * 3, 4, 1, 0xfb8500);
    }
  }
  // 308 full-length mirror on a stand (collides).
  {
    const [x, y] = at(308);
    c.box(x + 4, y, 8, 14, 0xc9a227, OUTLINE);
    c.rect(x + 5, y + 1, 6, 12, 0xcfe8f3);
    for (let i = 0; i < 3; i++) c.set(x + 6 + i, y + 5 - i, W);
    c.rect(x + 3, y + 14, 10, 2, OUTLINE);
  }
  // 309 SALE standee: red board on a foot (collides).
  {
    const [x, y] = at(309);
    c.box(x + 3, y + 1, 10, 10, 0xd00000, OUTLINE);
    c.rect(x + 5, y + 4, 6, 1, W);
    c.rect(x + 5, y + 6, 6, 1, W);
    c.rect(x + 7, y + 11, 2, 3, OUTLINE);
    c.rect(x + 4, y + 14, 8, 2, OUTLINE);
  }
  // 310 a stack of shopping bags (collides).
  {
    const [x, y] = at(310);
    c.box(x + 2, y + 6, 6, 9, 0xffd166, OUTLINE);
    c.box(x + 7, y + 4, 7, 11, 0xef476f, OUTLINE);
    c.rect(x + 4, y + 4, 2, 2, OUTLINE);
    c.rect(x + 9, y + 2, 3, 2, OUTLINE);
  }
  // 311 toy shelf: a ball, blocks and a teddy (collides).
  {
    const [x, y] = at(311);
    c.box(x, y, TILE, TILE, 0xfff1e6, OUTLINE);
    c.rect(x + 1, y + 7, 14, 1, 0xb08968);
    c.box(x + 2, y + 2, 4, 4, 0x118ab2, OUTLINE);
    c.box(x + 9, y + 1, 5, 5, 0xef476f, OUTLINE);
    c.box(x + 3, y + 9, 5, 6, 0x9c6644, OUTLINE);
    c.rect(x + 10, y + 10, 3, 3, 0x06d6a0);
  }
  // 312 TV wall: three screens showing colour bars (collides).
  {
    const [x, y] = at(312);
    c.rect(x, y, TILE, TILE, 0xdee2e6);
    for (let k = 0; k < 3; k++) {
      c.box(x + 1, y + 1 + k * 5, 14, 4, 0x111111, OUTLINE);
      for (let b = 0; b < 4; b++) c.rect(x + 2 + b * 3, y + 2 + k * 5, 3, 2, shirts[(b + k) % shirts.length]);
    }
  }
  // 313 perfume shelf: glass shelves of bottles (collides).
  {
    const [x, y] = at(313);
    c.box(x, y, TILE, TILE, 0xf1f3f5, OUTLINE);
    const glass = [0xffc8dd, 0xbde0fe, 0xffd166, 0xcdb4db];
    for (let r = 0; r < 2; r++) {
      c.rect(x + 1, y + 7 + r * 7, 14, 1, 0xadb5bd);
      for (let k = 0; k < 4; k++) c.box(x + 2 + k * 3, y + 3 + r * 7, 2, 4, glass[(k + r) % 4], 0x6c757d);
    }
  }
  // 314 hall door: padded double doors (a door).
  {
    const [x, y] = at(314);
    c.box(x, y, TILE, TILE, 0x3c0d1a, OUTLINE);
    c.rect(x + 1, y + 1, 6, 14, 0x6a040f);
    c.rect(x + 9, y + 1, 6, 14, 0x6a040f);
    for (let k = 0; k < 3; k++) {
      c.set(x + 4, y + 4 + k * 4, 0xc9a227);
      c.set(x + 12, y + 4 + k * 4, 0xc9a227);
    }
  }
  // 315 empty rack: a bare rail with hangers (a dying shop) (collides).
  {
    const [x, y] = at(315);
    c.rect(x + 1, y + 2, 14, 1, 0x8d99ae);
    c.rect(x + 1, y + 2, 1, 13, 0x6c757d);
    c.rect(x + 14, y + 2, 1, 13, 0x6c757d);
    for (let k = 0; k < 3; k++) c.rect(x + 4 + k * 3, y + 3, 1, 2, 0x6c757d);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  }
  // 316 a display under a dust sheet (collides).
  {
    const [x, y] = at(316);
    c.box(x + 1, y + 3, 14, 12, 0xd6ccc2, 0x9c8f80);
    c.rect(x + 3, y + 5, 3, 1, 0xbcb0a2);
    c.rect(x + 8, y + 9, 5, 1, 0xbcb0a2);
    c.rect(x + 1, y + 15, 14, 1, 0x8c8270);
  }
  // 317 projector beam: pale light across the dark floor (walkable overlay).
  {
    const [x, y] = at(317);
    for (let i = 0; i < TILE; i += 2) for (let j = (i / 2) % 2; j < TILE; j += 4) c.set(x + j, y + i, 0x6c6f8a);
  }
  // 318 aisle runner: carpet with a gold edge (walkable).
  {
    const [x, y] = at(318);
    c.rect(x, y, TILE, TILE, 0x5c1028);
    c.rect(x + 1, y, 1, TILE, 0xc9a227);
    c.rect(x + 14, y, 1, TILE, 0xc9a227);
  }
  // 319 dark hall floor.
  {
    const [x, y] = at(319);
    c.rect(x, y, TILE, TILE, 0x241016);
    speckle(c, x, y, 0x2e1620, 0.1, 319);
  }
}

// Friends' adda (ids 416-447): where a friend hangs out.
function socialTiles(c, at) {
  // 416 a red plastic chair, the kind every Delhi function and tapri has (overlay).
  {
    const [x, y] = at(416);
    const RED = 0xd62828;
    c.box(x + 4, y + 1, 8, 7, RED, OUTLINE);
    c.rect(x + 5, y + 2, 6, 1, 0xf07167);
    c.rect(x + 5, y + 4, 6, 1, 0xa4161a);
    c.box(x + 3, y + 8, 10, 3, RED, OUTLINE);
    c.rect(x + 4, y + 11, 1, 4, OUTLINE);
    c.rect(x + 11, y + 11, 1, 4, OUTLINE);
    c.rect(x + 6, y + 11, 1, 3, 0xa4161a);
    c.rect(x + 9, y + 11, 1, 3, 0xa4161a);
  }
  // 417 a wooden stool with two kulhads of chai and a plate of rusk (overlay).
  {
    const [x, y] = at(417);
    c.box(x + 2, y + 7, 12, 3, 0xa0522d, OUTLINE);
    c.rect(x + 3, y + 10, 1, 5, OUTLINE);
    c.rect(x + 12, y + 10, 1, 5, OUTLINE);
    for (const cx of [4, 9]) {
      c.box(x + cx, y + 3, 4, 4, 0xc8553d, OUTLINE);
      c.rect(x + cx + 1, y + 4, 2, 1, 0xf1dca7);
    }
    c.set(x + 6, y + 1, 0xe0e0e0);
    c.set(x + 11, y + 2, 0xe0e0e0);
  }
}

// Office life (ids 592-623): the hub's own office buildings and what happens in them.
function officeLifeTiles(c, at) {
  // 592 a standing desk: a raised top on a steel column with a monitor (overlay).
  {
    const [x, y] = at(592);
    c.rect(x + 7, y + 8, 2, 7, 0x8d99ae);
    c.rect(x + 4, y + 14, 8, 1, OUTLINE);
    c.box(x + 1, y + 6, 14, 3, 0xe9ecef, OUTLINE);
    c.box(x + 4, y + 1, 8, 5, 0x2b2d42, OUTLINE);
    c.rect(x + 5, y + 2, 6, 3, 0x57d8f0);
  }
  // 593-594 a ping-pong table, left and right halves with the net between (overlay).
  for (const [id, side] of [
    [593, "left"],
    [594, "right"],
  ]) {
    const [x, y] = at(id);
    const left = side === "left";
    c.rect(x + (left ? 1 : 0), y + 4, left ? 15 : 15, 9, OUTLINE);
    c.rect(x + (left ? 2 : 0), y + 5, 14 - (left ? 1 : 1), 7, 0x1d6f42);
    c.rect(x + (left ? 2 : 0), y + 8, 14, 1, 0xf4f1de);
    c.rect(x + (left ? 15 : 0), y + 3, 1, 11, 0xf4f1de);
    c.rect(x + (left ? 3 : 12), y + 13, 1, 3, OUTLINE);
    if (left) c.box(x + 5, y + 1, 3, 3, 0xd62828, OUTLINE);
    else c.set(x + 8, y + 6, 0xffffff);
  }
  // 595 an old teak desk with a green blotter, a brass bell and a stack of files (overlay).
  {
    const [x, y] = at(595);
    c.box(x, y + 5, TILE, 9, 0x6d3f1f, OUTLINE);
    c.rect(x + 1, y + 6, 14, 1, 0x8b5a2b);
    c.rect(x + 3, y + 7, 7, 4, 0x2f6b3a);
    c.box(x + 10, y + 2, 5, 6, 0xf1dca7, OUTLINE);
    c.rect(x + 11, y + 4, 3, 1, 0xd62828);
    c.set(x + 1, y + 4, 0xe0a417);
    c.rect(x + 1, y + 14, 2, 2, 0x4a2c14);
    c.rect(x + 13, y + 14, 2, 2, 0x4a2c14);
  }
  // 596 Connaught Place's white colonnade, seen past the balcony: pillars and arches (solid).
  {
    const [x, y] = at(596);
    c.rect(x, y, TILE, TILE, 0x9ec9e8);
    c.rect(x, y, TILE, 4, 0xf4f1de);
    c.rect(x, y + 3, TILE, 1, 0xd8d2c0);
    c.rect(x + 1, y + 4, 4, 12, 0xf4f1de);
    c.rect(x + 11, y + 4, 4, 12, 0xf4f1de);
    c.rect(x + 4, y + 4, 1, 12, 0xd8d2c0);
    c.rect(x + 14, y + 4, 1, 12, 0xd8d2c0);
    c.rect(x + 5, y + 4, 6, 2, 0xf4f1de);
    c.rect(x + 6, y + 6, 4, 1, 0xf4f1de);
    c.rect(x, y + 14, TILE, 2, 0xbfb8a5);
  }
  // 597 a wrought-iron balcony railing (overlay, solid).
  {
    const [x, y] = at(597);
    c.rect(x, y + 4, TILE, 2, 0x2b2d42);
    c.rect(x, y + 13, TILE, 1, 0x2b2d42);
    for (let i = 1; i < TILE; i += 3) c.rect(x + i, y + 6, 1, 7, 0x3d405b);
    for (let i = 2; i < TILE; i += 6) c.box(x + i, y + 8, 3, 3, 0x3d405b, 0x2b2d42);
  }
  // 598 a tall arched window in a heritage wall, green shutters folded back (solid).
  {
    const [x, y] = at(598);
    c.rect(x, y, TILE, TILE, 0xe8dcc2);
    c.rect(x + 3, y + 3, 10, 13, 0x6d3f1f);
    c.rect(x + 4, y + 2, 8, 1, 0x6d3f1f);
    c.rect(x + 4, y + 4, 8, 12, 0xa8d8ef);
    c.rect(x + 5, y + 3, 6, 1, 0xa8d8ef);
    c.rect(x + 7, y + 3, 2, 13, 0x6d3f1f);
    c.rect(x + 4, y + 9, 8, 1, 0x6d3f1f);
    c.rect(x + 1, y + 4, 2, 11, 0x2f6b3a);
    c.rect(x + 13, y + 4, 2, 11, 0x2f6b3a);
  }
  // 599 the biometric attendance machine on its stand: a thumb pad and a tiny screen (overlay).
  {
    const [x, y] = at(599);
    c.rect(x + 7, y + 9, 2, 6, 0x8d99ae);
    c.rect(x + 5, y + 14, 6, 1, OUTLINE);
    c.box(x + 3, y + 1, 10, 9, 0x2b2d42, OUTLINE);
    c.rect(x + 5, y + 2, 6, 3, 0x2ecc71);
    c.box(x + 6, y + 6, 4, 3, 0xb0b8c4, OUTLINE);
  }
  // 600 a birthday cake with candles on a pantry table (overlay).
  {
    const [x, y] = at(600);
    c.box(x + 1, y + 9, 14, 5, 0xb5793f, OUTLINE);
    c.box(x + 3, y + 5, 10, 5, 0xf8bbd0, OUTLINE);
    c.rect(x + 4, y + 7, 8, 1, 0xffffff);
    for (const cx of [5, 8, 11]) {
      c.rect(x + cx, y + 2, 1, 3, 0x2f8cff);
      c.set(x + cx, y + 1, 0xffd23f);
    }
    c.rect(x + 2, y + 14, 1, 2, OUTLINE);
    c.rect(x + 13, y + 14, 1, 2, OUTLINE);
  }
  // 601 a red fire extinguisher on a wall bracket (overlay).
  {
    const [x, y] = at(601);
    c.box(x + 5, y + 4, 6, 11, 0xd62828, OUTLINE);
    c.rect(x + 6, y + 5, 1, 8, 0xf07167);
    c.box(x + 6, y + 1, 4, 3, 0x2b2d42, OUTLINE);
    c.rect(x + 10, y + 2, 3, 1, 0x2b2d42);
    c.rect(x + 12, y + 3, 1, 6, 0x2b2d42);
    c.rect(x + 6, y + 8, 4, 2, 0xf4f1de);
  }
  // 602 boxes of Diwali mithai and a diya on a table (overlay).
  {
    const [x, y] = at(602);
    c.box(x + 1, y + 9, 14, 5, 0xb5793f, OUTLINE);
    c.box(x + 2, y + 4, 6, 5, 0xe0a417, OUTLINE);
    c.rect(x + 3, y + 6, 4, 1, 0xd62828);
    c.box(x + 8, y + 5, 6, 4, 0xd62828, OUTLINE);
    c.rect(x + 9, y + 6, 4, 1, 0xffd23f);
    c.rect(x + 6, y + 2, 3, 1, 0xc8553d);
    c.set(x + 7, y + 1, 0xffd23f);
  }
  // 603 a heritage terrazzo floor: grey chips in cream, with a border line (ground).
  {
    const [x, y] = at(603);
    c.rect(x, y, TILE, TILE, 0xe3dccb);
    speckle(c, x, y, 0xb8ae98, 0.14, 603);
    speckle(c, x, y, 0x8a7f6a, 0.05, 6031);
    c.rect(x, y + TILE - 1, TILE, 1, 0xc9bea6);
    c.rect(x + TILE - 1, y, 1, TILE, 0xc9bea6);
  }
  // 604 a startup's wall: exposed brick with a pink neon squiggle (solid).
  {
    const [x, y] = at(604);
    bricks(c, x, y, 0xa0522d, 0x7a3e22, 604);
    c.rect(x + 2, y + 5, 12, 1, 0xff4fa3);
    c.rect(x + 2, y + 5, 1, 5, 0xff4fa3);
    c.rect(x + 2, y + 9, 6, 1, 0xff4fa3);
    c.rect(x + 8, y + 7, 1, 3, 0xff4fa3);
    c.rect(x + 8, y + 7, 6, 1, 0xff4fa3);
    c.rect(x + 13, y + 5, 1, 3, 0xff4fa3);
  }
  // 605 a tea-coffee vending machine with a chai button the size of a fist (overlay).
  {
    const [x, y] = at(605);
    c.box(x + 2, y + 1, 12, 14, 0xc8553d, OUTLINE);
    c.rect(x + 4, y + 3, 8, 3, 0xf1dca7);
    c.rect(x + 4, y + 7, 3, 2, 0xffd23f);
    c.rect(x + 9, y + 7, 3, 2, 0x6d3f1f);
    c.box(x + 6, y + 10, 4, 4, 0x2b2d42, OUTLINE);
    c.rect(x + 7, y + 11, 2, 2, 0xf4f1de);
  }
  // 606 the green fire-assembly-point board on a post (overlay).
  {
    const [x, y] = at(606);
    c.rect(x + 7, y + 9, 2, 7, 0x8d99ae);
    c.box(x + 2, y + 1, 12, 9, 0x2a9d8f, OUTLINE);
    c.rect(x + 4, y + 3, 2, 2, 0xffffff);
    c.rect(x + 7, y + 3, 5, 1, 0xffffff);
    c.rect(x + 7, y + 5, 4, 1, 0xffffff);
    c.rect(x + 4, y + 7, 8, 1, 0xffffff);
  }
  // 607 your own desk: a workstation with a name plate, a plant and your mug (overlay).
  {
    const [x, y] = at(607);
    c.box(x, y + 7, TILE, 7, 0xd09a5e, OUTLINE);
    c.box(x + 3, y + 1, 9, 6, 0x2b2d42, OUTLINE);
    c.rect(x + 4, y + 2, 7, 4, 0x57d8f0);
    c.box(x + 2, y + 10, 7, 3, 0xffd23f, OUTLINE);
    c.box(x + 11, y + 9, 3, 3, 0xffffff, OUTLINE);
    c.rect(x + 12, y + 4, 2, 3, 0x2ecc71);
    c.rect(x + 1, y + 14, 2, 2, OUTLINE);
    c.rect(x + 13, y + 14, 2, 2, OUTLINE);
  }
}

// Tileset: 4 columns; ids 0-11 are indoor, 12-63 outdoor, 64 onward furniture for generated interiors. Tile ids (0-based) are listed in docs/art-pipeline.md.
// Brick courses with staggered joints, for walls that show their bricks.
function bricks(c, x, y, base, joint, seed) {
  c.rect(x, y, TILE, TILE, base);
  for (let row = 0; row < 4; row++) {
    c.rect(x, y + row * 4 + 3, TILE, 1, joint);
    for (let i = row % 2 ? 2 : 6; i < TILE; i += 8) c.rect(x + i, y + row * 4, 1, 3, joint);
  }
  speckle(c, x, y, joint, 0.03, seed);
}

// A round canopy for the big trees, lit from the top left, with an optional speckle of fruit or flowers.
function canopy(c, x, y, r, cy, dark, mid, light, dots, seed) {
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const d = Math.hypot(i - 7.5, j - cy);
      if (d >= r) continue;
      const lit = Math.hypot(i - 5, j - (cy - 3)) < r * 0.55;
      c.set(x + i, y + j, d > r - 1 ? OUTLINE : lit ? light : noise(i, j, seed) < 0.25 ? dark : mid);
      if (dots && d < r - 1.5 && noise(i, j, seed + 1) < 0.1) c.set(x + i, y + j, dots);
    }
}

// The look of each district: havelis, bungalows, glass, builder floors, sheds, societies and street furniture.
function districtTiles(c, at) {
  const T = (id, paint) => paint(...at(id));
  // 224 haveli wall (ochre lime plaster, cracked), 225 faded maroon
  for (const [id, base, light, dark] of [
    [224, 0xe3b45e, 0xf2d08a, 0xb07f36],
    [225, 0xa8524a, 0xc97a6c, 0x7a3532],
  ])
    T(id, (x, y) => {
      wall(c, x, y, base, light, dark);
      speckle(c, x, y + 3, dark, 0.06, id, 9);
      c.set(x + 4, y + 5, dark);
      c.set(x + 5, y + 6, dark);
      c.set(x + 5, y + 7, dark);
      c.rect(x, y + 2, TILE, 1, dark);
    });
  // 226 haveli roof: flat, parapet along the top, a charpai and a kite
  T(226, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xc9a878);
    speckle(c, x, y, 0xb08f62, 0.12, 226);
    c.rect(x, y, TILE, 3, 0xe8c890);
    c.rect(x, y + 3, TILE, 1, 0x8f6b42);
    for (let i = 1; i < TILE; i += 4) c.rect(x + i, y, 2, 1, 0x8f6b42);
    c.box(x + 2, y + 7, 8, 5, 0x9c6a3a, OUTLINE);
    for (let i = 3; i < 9; i += 2) c.rect(x + i, y + 8, 1, 3, 0xe8d6a8);
    c.set(x + 12, y + 6, 0xff4d6d);
    c.set(x + 13, y + 5, 0xff4d6d);
    c.set(x + 13, y + 7, 0xff4d6d);
    c.set(x + 14, y + 6, 0xff4d6d);
    c.set(x + 13, y + 6, 0xffd23f);
    c.rect(x, y + 15, TILE, 1, 0x8f6b42);
  });
  // 227 jharokha (overlay): a carved stone balcony with a little dome on brackets
  T(227, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [1, 6, 9],
        [2, 4, 11],
        [3, 3, 12],
      ],
      0xd99a4a,
    );
    c.rect(x + 3, y + 4, 10, 1, 0x8f5a2a);
    c.box(x + 3, y + 5, 10, 7, 0x3a2a30, OUTLINE);
    c.rect(x + 5, y + 6, 1, 5, 0xd99a4a);
    c.rect(x + 8, y + 6, 1, 5, 0xd99a4a);
    c.rect(x + 11, y + 6, 1, 5, 0xd99a4a);
    c.rect(x + 2, y + 12, 12, 2, 0xd99a4a);
    c.rect(x + 2, y + 12, 12, 1, 0xf2c27a);
    c.set(x + 4, y + 14, 0x8f5a2a);
    c.set(x + 11, y + 14, 0x8f5a2a);
    autoOutline(c, x, y);
  });
  // 228 arched door (overlay): studded wooden doors under a pointed arch
  T(228, (x, y) => {
    spans(
      c,
      x,
      y,
      [
        [1, 6, 9],
        [2, 4, 11],
        [3, 3, 12],
      ],
      0xd99a4a,
    );
    c.rect(x + 2, y + 4, 12, 12, 0xd99a4a);
    spans(
      c,
      x,
      y,
      [
        [3, 7, 8],
        [4, 5, 10],
        [5, 4, 11],
      ],
      0x6e3820,
    );
    c.rect(x + 4, y + 6, 8, 10, 0x6e3820);
    c.rect(x + 8, y + 4, 1, 12, 0x3e1f10);
    for (let j = 7; j < 15; j += 3) for (const i of [5, 7, 10]) c.set(x + i, y + j, 0xffd23f);
    autoOutline(c, x, y);
  });
  // 229 cobbles: worn grey-brown stones in a lane
  T(229, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x7c6f62);
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < 3; col++) {
        const sx = x + col * 6 - (row % 2) * 3 + 1;
        const sy = y + row * 4 + 1;
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 2; j++) if (sx + i >= x && sx + i < x + TILE) c.set(sx + i, sy + j, 0x9a8c7c);
        if (sx >= x) c.set(sx, sy, 0xb3a593);
      }
    speckle(c, x, y, 0x5e5349, 0.05, 229);
  });
  // 230 wires (overlay): cables strung edge to edge, slightly slack, with a loop and a cut-off end
  T(230, (x, y) => {
    for (const [y0, y1, col] of [
      [2, 3, 0x1e1e24],
      [4, 4, 0x2b2b30],
      [5, 7, 0x1e1e24],
      [8, 7, 0x3a3a44],
      [3, 9, 0x2b2b30],
    ])
      for (let i = 0; i < TILE; i++) {
        const t = i / 15;
        c.set(x + i, y + Math.round(y0 + (y1 - y0) * t + 2 * t * (1 - t)), col);
      }
    for (const [i, j] of [
      [10, 9],
      [10, 10],
      [11, 11],
      [12, 11],
      [13, 10],
    ])
      c.set(x + i, y + j, 0x1e1e24);
    c.set(x + 5, y + 10, 0x1e1e24);
    c.set(x + 5, y + 11, 0x1e1e24);
  });
  // 231 electric pole (overlay): concrete pole, transformer and a bird's nest of wire
  T(231, (x, y) => {
    c.rect(x + 7, y + 2, 2, 14, 0x9aa3b0);
    c.rect(x + 7, y + 2, 1, 14, 0xc9ccd1);
    c.rect(x + 2, y + 3, 12, 1, 0x5d616d);
    c.box(x + 9, y + 7, 5, 5, 0x5d7a6a, OUTLINE);
    c.rect(x + 10, y + 8, 3, 1, 0x8fb09e);
    for (let i = 0; i < 6; i++) c.set(x + 3 + i * 2, y + 4 + (i % 3), 0x1e1e24);
    c.rect(x + 3, y + 5, 4, 2, 0x1e1e24);
    c.set(x + 1, y + 2, 0x1e1e24);
    c.set(x + 14, y + 2, 0x1e1e24);
    autoOutline(c, x, y);
  });
  // 232 bungalow wall: whitewash with a pilaster and a green-shuttered window
  T(232, (x, y) => {
    wall(c, x, y, 0xf4f1e6, 0xffffff, 0xd8d2c0);
    c.rect(x, y + 2, 2, 11, 0xe2dccb);
    c.rect(x + 14, y + 2, 2, 11, 0xe2dccb);
    c.box(x + 5, y + 4, 6, 7, 0x3a7a4a, OUTLINE);
    c.rect(x + 7, y + 5, 2, 5, 0x2b4a5e);
  });
  // 233 bungalow roof: hipped terracotta with a ridge
  T(233, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xc8643c);
    for (let row = 0; row < 5; row++) c.rect(x, y + row * 3 + 2, TILE, 1, 0x9a4428);
    c.rect(x, y, TILE, 1, 0xe48a5c);
    c.rect(x, y + 7, TILE, 1, 0xe48a5c);
    c.rect(x, y + 15, TILE, 1, 0x7a3420);
  });
  // 234 neem (overlay): a huge dark canopy with feathery edges
  T(234, (x, y) => {
    c.rect(x + 6, y + 11, 4, 5, OUTLINE);
    c.rect(x + 7, y + 11, 2, 4, 0x6e4a2a);
    canopy(c, x, y, 8, 6.5, 0x1f6a2a, 0x2a8034, 0x4aa648, 0, 234);
  });
  // 235 jamun (overlay): dense dark leaves with purple berries
  T(235, (x, y) => {
    c.rect(x + 6, y + 11, 4, 5, OUTLINE);
    c.rect(x + 7, y + 11, 2, 4, 0x5a3a22);
    canopy(c, x, y, 7.5, 6, 0x184f26, 0x23602e, 0x3d8a44, 0x5a2a6e, 235);
  });
  // 236 ashoka (overlay): tall and narrow, drooping
  T(236, (x, y) => {
    for (let j = 0; j < 16; j++) {
      const half = Math.min(4, 1 + Math.floor(j / 3));
      for (let i = 8 - half; i < 8 + half; i++) c.set(x + i, y + j, i < 8 ? 0x3d9a40 : 0x237030);
    }
    for (let j = 2; j < 16; j += 3) c.set(x + 6, y + j, 0x66c25a);
    c.rect(x + 7, y + 14, 2, 2, 0x6e4a2a);
    autoOutline(c, x, y);
  });
  // 237 gulmohar (overlay): a spreading canopy, flame red
  T(237, (x, y) => {
    c.rect(x + 6, y + 11, 4, 5, OUTLINE);
    c.rect(x + 7, y + 11, 2, 4, 0x6e4a2a);
    canopy(c, x, y, 7.5, 6, 0xb8281e, 0xe0442a, 0xff7a4a, 0x3d8f31, 237);
  });
  // 238 mirror glass: dark blue panels with a diagonal glare
  T(238, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x1f3f6e);
    for (let j = 0; j < TILE; j++)
      for (let i = 0; i < TILE; i++)
        if ((i + j) % 16 < 3) c.set(x + i, y + j, (i + j) % 16 === 1 ? 0x9fd8ff : 0x3f6fae);
    c.rect(x, y + 7, TILE, 1, 0x0f2240);
    c.rect(x + 7, y, 1, TILE, 0x0f2240);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 239 viaduct pillar (overlay): a concrete pier from above, its cap and shadow
  T(239, (x, y) => {
    c.rect(x + 3, y + 12, 12, 3, 0x3a3d46);
    c.box(x + 1, y + 1, 14, 6, 0xc9ccd1, OUTLINE);
    c.rect(x + 2, y + 2, 12, 1, 0xe8eaee);
    c.box(x + 5, y + 6, 6, 9, 0xb0b4bc, OUTLINE);
    c.rect(x + 6, y + 7, 2, 7, 0xd6d9de);
  });
  // 240 viaduct deck (overlay): the concrete deck overhead, parapets and a rail
  T(240, (x, y) => {
    c.rect(x, y + 1, TILE, 13, 0xa9adb6);
    c.rect(x, y + 1, TILE, 2, 0xd6d9de);
    c.rect(x, y + 12, TILE, 2, 0x7d818b);
    c.rect(x, y + 6, TILE, 1, 0x5d616d);
    c.rect(x, y + 8, TILE, 1, 0x5d616d);
    for (let i = 1; i < TILE; i += 4) c.rect(x + i, y + 5, 2, 5, 0x8b5a33);
    c.rect(x, y, TILE, 1, OUTLINE);
    c.rect(x, y + 14, TILE, 1, OUTLINE);
  });
  // 241 builder-floor facade: beige tiles with a dark band per floor
  T(241, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xe8d2b0);
    for (let j = 0; j < TILE; j += 4) c.rect(x, y + j, TILE, 1, 0xcbb38e);
    for (let i = 0; i < TILE; i += 4) c.rect(x + i, y, 1, TILE, 0xd8c09c);
    c.rect(x, y + 12, TILE, 3, 0x8a6e5a);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 242 balcony (overlay): steel grill, a plant and washing on the line
  T(242, (x, y) => {
    c.rect(x + 1, y + 4, 14, 1, 0x3a3a44);
    for (const [cx, col] of [
      [3, 0xff4d6d],
      [7, 0x2f8cff],
      [11, 0xffd23f],
    ])
      c.rect(x + cx, y + 5, 3, 4, col);
    c.box(x, y + 9, TILE, 6, 0x6e6e78, OUTLINE);
    for (let i = 2; i < 15; i += 2) c.rect(x + i, y + 10, 1, 4, 0x2b2b30);
    c.set(x + 13, y + 8, 0x2e9e4a);
    c.set(x + 12, y + 7, 0x2e9e4a);
    c.set(x + 14, y + 7, 0x2e9e4a);
  });
  // 243 shed wall: corrugated blue-grey sheet
  T(243, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x7d93a8);
    for (let i = 0; i < TILE; i += 3) {
      c.rect(x + i, y, 1, TILE, 0x5d7186);
      c.rect(x + i + 1, y, 1, TILE, 0xa0b4c6);
    }
    speckle(c, x, y + 9, 0xb07040, 0.12, 243, 6);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 244 shed roof: sawtooth, glazed north lights
  T(244, (x, y) => {
    for (let row = 0; row < 2; row++) {
      const yy = y + row * 8;
      c.rect(x, yy, TILE, 5, 0x8d99ae);
      c.rect(x, yy, TILE, 1, 0xb8c2d2);
      c.rect(x, yy + 5, TILE, 3, 0x9fd3e8);
      c.rect(x, yy + 7, TILE, 1, 0x4a5566);
    }
  });
  // 245 chimney (overlay): a brick stack and a grey puff
  T(245, (x, y) => {
    c.rect(x + 6, y + 6, 4, 10, 0xa65a3a);
    c.rect(x + 6, y + 6, 1, 10, 0xc97a52);
    c.rect(x + 5, y + 6, 6, 1, 0x7a3a24);
    for (const [cx, cy, r] of [
      [8, 3, 2.6],
      [11, 2, 2],
      [5, 2, 1.6],
    ])
      for (let j = 0; j < 6; j++)
        for (let i = 0; i < TILE; i++) if (Math.hypot(i - cx, j - cy) < r) c.set(x + i, y + j, 0xb8b4ab);
    autoOutline(c, x, y);
  });
  // 246-247 truck, facing left, two tiles wide: painted cab, tarp over the load, Horn OK Please
  {
    const [x, y] = at(246);
    c.box(x + 1, y + 3, 10, 10, 0xff8c1a, OUTLINE);
    c.box(x + 2, y + 4, 5, 4, 0x9fe3f5, OUTLINE);
    c.rect(x + 1, y + 9, 10, 1, 0x2f8cff);
    c.rect(x + 1, y + 11, 10, 1, 0xffd23f);
    c.box(x + 10, y + 1, 21, 12, 0x2f6fb0, OUTLINE);
    for (let i = 12; i < 30; i += 4) c.rect(x + i, y + 2, 1, 10, 0x1f4f80);
    c.rect(x + 11, y + 2, 19, 1, 0x5f9fe0);
    for (let i = 0; i < 6; i++) c.set(x + 22 + i * 1, y + 11, i % 2 ? 0xffd23f : 0xff4d6d);
    for (const wx of [3, 17, 24]) {
      c.box(x + wx, y + 11, 5, 5, 0x2b2b30, OUTLINE);
      c.set(x + wx + 2, y + 13, 0x8d99ae);
    }
    c.set(x + 1, y + 10, 0xfff1a8);
  }
  // 248 factory gate (overlay): a sliding steel gate, painted, with a wicket
  T(248, (x, y) => {
    c.box(x, y + 2, TILE, 14, 0x3f6f9a, OUTLINE);
    for (let i = 2; i < 15; i += 3) c.rect(x + i, y + 3, 1, 12, 0x2a4f70);
    c.rect(x + 1, y + 3, 14, 1, 0x6f9fca);
    c.box(x + 4, y + 7, 6, 9, 0x2a4f70, OUTLINE);
    c.rect(x, y + 1, TILE, 1, 0xffd23f);
    c.set(x + 8, y + 11, 0xffd23f);
  });
  // 249 society wall: cream with a coping and a tile band
  T(249, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xf0e0c0);
    c.rect(x, y, TILE, 3, 0xb0a080);
    c.rect(x, y, TILE, 1, 0xd8c8a8);
    c.rect(x, y + 8, TILE, 2, 0xc85a3a);
    c.rect(x, y + 13, TILE, 2, 0xa89878);
    c.rect(x + 7, y + 3, 1, 10, 0xd8c8a8);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 250 boom barrier (overlay): a red and white pole across the way in
  T(250, (x, y) => {
    for (let i = 0; i < TILE; i++) c.rect(x + i, y + 6, 1, 3, Math.floor(i / 3) % 2 ? 0xffffff : 0xe03a3a);
    c.rect(x, y + 5, TILE, 1, OUTLINE);
    c.rect(x, y + 9, TILE, 1, OUTLINE);
    c.box(x, y + 4, 3, 8, 0x5d616d, OUTLINE);
  });
  // 251 guard cabin (overlay): a little white booth with a window and a register
  T(251, (x, y) => {
    c.box(x + 1, y + 1, 14, 4, 0x2f6fb0, OUTLINE);
    c.box(x + 2, y + 4, 12, 12, 0xf4f1de, OUTLINE);
    c.box(x + 4, y + 6, 8, 4, 0x7fd3f0, OUTLINE);
    c.rect(x + 3, y + 11, 10, 2, 0x8b5a33);
    c.rect(x + 5, y + 11, 4, 1, 0xf4f1de);
  });
  // 252 apartment wall: CGHS brick-red with cream bands and windows
  T(252, (x, y) => {
    bricks(c, x, y, 0xb85a44, 0x8a3e2e, 252);
    c.rect(x, y, TILE, 2, 0xf0e0c0);
    c.box(x + 2, y + 4, 5, 6, 0x7fd3f0, OUTLINE);
    c.box(x + 9, y + 4, 5, 6, 0x7fd3f0, OUTLINE);
    c.rect(x + 3, y + 5, 1, 2, 0xd6f4ff);
    c.rect(x + 10, y + 5, 1, 2, 0xd6f4ff);
    c.rect(x, y + 12, TILE, 2, 0xf0e0c0);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 253 coaching board (overlay): a loud flex banner, a face and a rank
  T(253, (x, y) => {
    c.box(x, y + 1, TILE, 12, 0xffd23f, OUTLINE);
    c.rect(x + 1, y + 2, 14, 3, 0xe03a3a);
    c.rect(x + 2, y + 3, 9, 1, 0xffffff);
    c.box(x + 2, y + 6, 5, 6, 0xf0b890, OUTLINE);
    c.rect(x + 3, y + 7, 3, 1, 0x2b2b30);
    c.rect(x + 8, y + 6, 6, 2, 0x2f6fb0);
    c.rect(x + 8, y + 9, 5, 1, 0x2b2b30);
    c.rect(x + 8, y + 11, 6, 1, 0x2b2b30);
    c.rect(x + 3, y + 13, 1, 3, OUTLINE);
    c.rect(x + 12, y + 13, 1, 3, OUTLINE);
  });
  // 254 e-rickshaw (overlay): green and white body, a roof and a battery box
  T(254, (x, y) => {
    c.box(x + 1, y + 1, 14, 3, 0x2e9e4a, OUTLINE);
    c.rect(x + 2, y + 2, 12, 1, 0x5fcf74);
    c.rect(x + 2, y + 4, 1, 4, OUTLINE);
    c.rect(x + 13, y + 4, 1, 4, OUTLINE);
    c.box(x + 1, y + 7, 14, 6, 0xf4f1de, OUTLINE);
    c.rect(x + 2, y + 9, 12, 1, 0x2e9e4a);
    c.box(x + 5, y + 4, 6, 3, 0x2f8cff, OUTLINE);
    wheel(c, x, y, 4, 13, 2);
    wheel(c, x, y, 12, 13, 2);
  });
  // 255 ATM (overlay): a booth with a bank-blue sign and a screen
  T(255, (x, y) => {
    c.box(x + 1, y + 1, 14, 15, 0xe8eaee, OUTLINE);
    c.rect(x + 2, y + 2, 12, 3, 0x1f4fa0);
    c.rect(x + 4, y + 3, 8, 1, 0xffffff);
    c.box(x + 4, y + 6, 8, 8, 0x5d616d, OUTLINE);
    c.rect(x + 5, y + 7, 6, 3, 0x57d8f0);
    c.rect(x + 5, y + 11, 6, 1, 0x2b2b30);
  });
  // 256 DTC bus stop (overlay): a shelter roof on posts, a bench and the route board
  T(256, (x, y) => {
    c.box(x, y + 1, TILE, 4, 0xe03a3a, OUTLINE);
    c.rect(x + 1, y + 2, 14, 1, 0xff7a6a);
    c.rect(x + 2, y + 5, 1, 10, OUTLINE);
    c.rect(x + 13, y + 5, 1, 10, OUTLINE);
    c.box(x + 4, y + 6, 8, 5, 0xf4f1de, OUTLINE);
    c.rect(x + 5, y + 7, 6, 1, 0x2e9e4a);
    c.rect(x + 5, y + 9, 4, 1, 0x2b2b30);
    c.box(x + 1, y + 12, 14, 3, 0x9aa3b0, OUTLINE);
  });
  // 257 paan shop (overlay): a tiny kiosk, hanging pouches, a mirror
  T(257, (x, y) => {
    c.box(x + 1, y + 1, 14, 3, 0x2e9e4a, OUTLINE);
    c.box(x + 1, y + 4, 14, 12, 0x8b5a33, OUTLINE);
    c.rect(x + 2, y + 4, 12, 4, 0x3a2a20);
    const p = [0xff4d6d, 0xffd23f, 0x2f8cff, 0xf4f1de, 0xff8c1a, 0x9b5de5];
    for (let i = 0; i < 6; i++) c.rect(x + 2 + i * 2, y + 4, 1, 2 + (i % 2), p[i]);
    c.rect(x + 2, y + 9, 12, 2, 0x3d8f31);
    c.rect(x + 3, y + 9, 2, 1, 0x86de66);
    c.rect(x + 10, y + 12, 3, 3, 0xbfe3f5);
  });
  // 258 sector sign (overlay): a green board on two posts, white lettering
  T(258, (x, y) => {
    c.box(x, y + 1, TILE, 9, 0x1f7a44, OUTLINE);
    c.rect(x + 1, y + 2, 14, 1, 0xffffff);
    c.rect(x + 3, y + 4, 4, 1, 0xffffff);
    c.rect(x + 9, y + 4, 4, 1, 0xffffff);
    c.rect(x + 3, y + 6, 7, 1, 0xffffff);
    c.rect(x + 1, y + 8, 14, 1, 0xffffff);
    c.rect(x + 3, y + 10, 1, 6, 0x8d99ae);
    c.rect(x + 12, y + 10, 1, 6, 0x8d99ae);
  });
  // 259 red pavers: interlocking, a yellow kerb line on top
  T(259, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xc0584a);
    for (let row = 0; row < 4; row++) {
      c.rect(x, y + row * 4 + 3, TILE, 1, 0x8f3a30);
      for (let i = row % 2 ? 0 : 4; i < TILE; i += 8) c.rect(x + i, y + row * 4, 1, 3, 0x8f3a30);
      c.rect(x, y + row * 4, TILE, 1, 0xd8786a);
    }
    c.rect(x, y, TILE, 1, 0xe8c040);
  });
  // 260 dry grass: tired yellow-green, bare patches
  T(260, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xb8b45a);
    speckle(c, x, y, 0xa09a48, 0.14, 260);
    speckle(c, x, y, 0xc8a878, 0.08, 261);
    for (let k = 0; k < 5; k++) {
      const bx = Math.floor(noise(k, 1, 260) * 14) + 1;
      const by = Math.floor(noise(k, 2, 260) * 13) + 2;
      c.set(x + bx, y + by, 0x7a7a30);
      c.set(x + bx, y + by - 1, 0xd8d080);
    }
  });
  // 261 dust: packed dirt with tyre tracks
  T(261, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xc4a27a);
    speckle(c, x, y, 0xa8865e, 0.12, 262);
    speckle(c, x, y, 0xdcc09a, 0.06, 263);
    for (const tx of [4, 11]) for (let j = 0; j < TILE; j += 2) c.rect(x + tx, y + j, 2, 1, 0x9a7a52);
  });
  // 262 colonnade: white Georgian columns in shadow
  T(262, (x, y) => {
    c.rect(x, y, TILE, TILE, 0x6e6a62);
    c.rect(x, y, TILE, 3, 0xf4f1e6);
    c.rect(x, y + 2, TILE, 1, 0xd8d2c0);
    for (const cx of [1, 9]) {
      c.rect(x + cx, y + 3, 6, 11, 0xf4f1e6);
      c.rect(x + cx + 4, y + 3, 2, 11, 0xd8d2c0);
      c.rect(x + cx + 1, y + 3, 1, 11, 0xffffff);
    }
    c.rect(x, y + 14, TILE, 1, 0xd8d2c0);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 263 concrete wall: government grey with a ribbon window
  T(263, (x, y) => {
    c.rect(x, y, TILE, TILE, 0xa8a49a);
    speckle(c, x, y, 0x8e8a80, 0.1, 263);
    c.rect(x, y + 4, TILE, 5, 0x3f5f7a);
    c.rect(x, y + 4, TILE, 1, 0x6f8faa);
    for (let i = 3; i < TILE; i += 4) c.rect(x + i, y + 4, 1, 5, 0x5d616d);
    c.rect(x, y + 10, TILE, 1, 0x7a766c);
    c.rect(x, y + 15, TILE, 1, OUTLINE);
  });
  // 264 handcart (overlay): a wooden thela piled with vegetables
  T(264, (x, y) => {
    const veg = [0xe03a3a, 0x3d8f31, 0xff8c1a, 0x9b5de5, 0x86de66];
    for (let i = 0; i < 12; i++) c.rect(x + 2 + i, y + 5 + (i % 2), 1, 2, veg[i % 5]);
    c.box(x + 1, y + 7, 14, 4, 0xa9774a, OUTLINE);
    c.rect(x + 2, y + 8, 12, 1, 0xd2a06a);
    c.rect(x + 14, y + 9, 2, 1, 0x7d5632);
    wheel(c, x, y, 4, 12, 3);
    wheel(c, x, y, 11, 12, 3);
  });
}

// Mall tiles (ids 272-287): floors, shop fronts, the frisking gate, food court, cinema, and the dust of dead malls.
function mallTiles(c, at) {
  const W = 0xffffff;
  // 272 pearl floor: cream polished tiles with a shine streak. 273 granite. 274 warm beige check. 275 dusty floor.
  {
    const [x, y] = at(272);
    c.rect(x, y, TILE, TILE, 0xf1e9da);
    c.rect(x, y + 7, TILE, 1, 0xdcd0bb);
    c.rect(x + 7, y, 1, TILE, 0xdcd0bb);
    for (let i = 0; i < 5; i++) c.set(x + 2 + i, y + 5 - i, W);
    for (let i = 0; i < 4; i++) c.set(x + 10 + i, y + 13 - i, W);
  }
  {
    const [x, y] = at(273);
    c.rect(x, y, TILE, TILE, 0x5a5f6b);
    speckle(c, x, y, 0x7c8290, 0.14, 273);
    speckle(c, x, y, 0x3e424c, 0.08, 274);
    c.rect(x, y + 15, TILE, 1, 0x3e424c);
    c.rect(x + 15, y, 1, TILE, 0x3e424c);
    c.set(x + 3, y + 3, 0xb8bfcc);
  }
  {
    const [x, y] = at(274);
    c.rect(x, y, TILE, TILE, 0xe3c9a0);
    c.rect(x, y, 8, 8, 0xd2b287);
    c.rect(x + 8, y + 8, 8, 8, 0xd2b287);
    c.set(x + 2, y + 10, 0xf4e2c2);
    c.set(x + 10, y + 2, 0xf4e2c2);
  }
  {
    const [x, y] = at(275);
    c.rect(x, y, TILE, TILE, 0xb8ad97);
    speckle(c, x, y, 0x9c917b, 0.18, 275);
    speckle(c, x, y, 0xcfc4ad, 0.06, 276);
    c.rect(x + 7, y, 1, TILE, 0xa0957f);
    for (let i = 0; i < 6; i++) c.set(x + 3 + i, y + 9 + (i % 2), 0x6f6656);
  }
  // 276 atrium inlay: a marble medallion in the floor (walkable).
  {
    const [x, y] = at(276);
    c.rect(x, y, TILE, TILE, 0xf1e9da);
    for (let j = 0; j < TILE; j++)
      for (let i = 0; i < TILE; i++) {
        const d = Math.hypot(i - 7.5, j - 7.5);
        if (d < 7 && d > 5.6) c.set(x + i, y + j, 0xc9a227);
        else if (d < 4.2 && (Math.abs(i - 7.5) < 1 || Math.abs(j - 7.5) < 1)) c.set(x + i, y + j, 0x7a4e9c);
      }
    c.rect(x + 7, y + 7, 2, 2, 0xc9a227);
  }
  // 277 shop front: glass window, lit inside, two mannequin silhouettes (collides).
  {
    const [x, y] = at(277);
    c.box(x, y, TILE, TILE, 0xfff4d6, OUTLINE);
    c.rect(x + 1, y + 1, TILE - 2, 2, 0xd8d2c0);
    c.rect(x + 1, y + 13, TILE - 2, 2, 0xb9b2a0);
    for (const m of [3, 10]) {
      c.rect(x + m + 1, y + 4, 2, 2, 0x8d99ae);
      c.rect(x + m, y + 6, 4, 4, 0xef476f);
      c.rect(x + m + 1, y + 10, 1, 3, 0x8d99ae);
      c.rect(x + m + 2, y + 10, 1, 3, 0x8d99ae);
    }
    c.set(x + 13, y + 2, W);
    c.set(x + 2, y + 11, W);
  }
  // 278 fascia: the dark sign band over a row of shops, with a strip light (collides).
  {
    const [x, y] = at(278);
    c.box(x, y, TILE, TILE, 0x2b2d42, OUTLINE);
    c.rect(x + 1, y + 2, TILE - 2, 1, 0xfde68a);
    c.rect(x + 1, y + 12, TILE - 2, 2, 0x444862);
    c.rect(x + 3, y + 6, 10, 3, 0x8d99ae);
  }
  // 279 shutter with a red TO LET notice (collides).
  {
    const [x, y] = at(279);
    c.box(x, y, TILE, TILE, 0x8a8f99, OUTLINE);
    for (let j = 2; j < TILE - 1; j += 2) c.rect(x + 1, y + j, TILE - 2, 1, 0x6b707a);
    speckle(c, x, y, 0xa0623a, 0.06, 279);
    c.box(x + 3, y + 5, 10, 6, 0xf4f1de, OUTLINE);
    c.rect(x + 5, y + 7, 2, 2, 0xd62828);
    c.rect(x + 9, y + 7, 2, 2, 0xd62828);
  }
  // 280 frisking gate: a door-frame metal detector with a red and a green lamp (walk through it).
  {
    const [x, y] = at(280);
    c.box(x + 1, y + 1, 3, 15, 0x9aa1ad, OUTLINE);
    c.box(x + 12, y + 1, 3, 15, 0x9aa1ad, OUTLINE);
    c.box(x + 1, y, 14, 3, 0x9aa1ad, OUTLINE);
    c.set(x + 2, y + 5, 0xd62828);
    c.set(x + 13, y + 5, 0x2ecc71);
    c.rect(x + 2, y + 8, 1, 6, 0xc5cad3);
    c.rect(x + 13, y + 8, 1, 6, 0xc5cad3);
  }
  // 281 bag scanner: an x-ray tunnel on a conveyor with a bag going in (collides).
  {
    const [x, y] = at(281);
    c.box(x, y + 3, TILE, 10, 0xb8bec9, OUTLINE);
    c.rect(x + 3, y + 5, 10, 6, 0x2b2d42);
    c.rect(x + 1, y + 12, TILE - 2, 2, 0x444862);
    c.box(x + 5, y + 7, 6, 4, 0x8b5a2b, OUTLINE);
    c.rect(x + 3, y + 5, 10, 1, 0x57b8ff);
  }
  // 282 food court counter: neon top, menu lights, steel counter (collides).
  {
    const [x, y] = at(282);
    c.box(x, y + 1, TILE, 6, 0x9b5de5, OUTLINE);
    c.rect(x + 2, y + 3, 3, 2, 0xfde68a);
    c.rect(x + 6, y + 3, 3, 2, 0xfde68a);
    c.rect(x + 10, y + 3, 4, 2, 0xfde68a);
    c.box(x, y + 7, TILE, 9, 0xc5cad3, OUTLINE);
    c.rect(x + 2, y + 9, 4, 2, 0xf77f00);
    c.rect(x + 9, y + 9, 4, 2, 0xd62828);
    c.rect(x + 1, y + 12, TILE - 2, 1, 0x9aa1ad);
  }
  // 283 mannequin on a stand (collides).
  {
    const [x, y] = at(283);
    c.rect(x + 6, y + 1, 4, 3, 0xe9e4d8);
    c.box(x + 4, y + 4, 8, 6, 0x118ab2, OUTLINE);
    c.rect(x + 6, y + 10, 1, 4, 0xe9e4d8);
    c.rect(x + 9, y + 10, 1, 4, 0xe9e4d8);
    c.rect(x + 4, y + 14, 8, 2, OUTLINE);
  }
  // 284 movie poster in a lit frame (collides).
  {
    const [x, y] = at(284);
    c.box(x + 2, y, 12, TILE, 0x1b1b2f, 0xc9a227);
    c.rect(x + 4, y + 2, 8, 6, 0xef476f);
    c.rect(x + 6, y + 4, 4, 4, 0xffd166);
    c.rect(x + 4, y + 10, 8, 1, W);
    c.rect(x + 5, y + 12, 6, 1, 0x8d99ae);
  }
  // 285 dust and a cobweb, over a dead mall's floor (walkable overlay).
  {
    const [x, y] = at(285);
    for (let i = 0; i < 6; i++) {
      c.set(x + i, y + i, 0xe0e0e0);
      c.set(x + i, y, 0xe0e0e0);
      c.set(x, y + i, 0xe0e0e0);
    }
    c.set(x + 3, y + 1, 0xe0e0e0);
    c.set(x + 1, y + 3, 0xe0e0e0);
    for (let i = 0; i < 9; i++) c.set(x + 5 + ((i * 7) % 9), y + 9 + ((i * 5) % 6), 0x8c8270);
    c.rect(x + 9, y + 12, 4, 2, 0x9c917b);
  }
  // 286 kiosk cart: a mall-aisle cart of phone covers and sunglasses (collides).
  {
    const [x, y] = at(286);
    c.box(x + 1, y + 1, 14, 3, 0xef476f, OUTLINE);
    c.rect(x + 3, y + 4, 1, 4, OUTLINE);
    c.rect(x + 12, y + 4, 1, 4, OUTLINE);
    c.box(x + 1, y + 8, 14, 7, 0xf4f1de, OUTLINE);
    const cols = [0x118ab2, 0xffd166, 0x06d6a0, 0x9b5de5];
    for (let i = 0; i < 4; i++) c.rect(x + 3 + i * 3, y + 9, 2, 3, cols[i]);
  }
  // 287 box office: a ticket window with a round grille (collides).
  {
    const [x, y] = at(287);
    c.box(x, y, TILE, TILE, 0x8b1e3f, OUTLINE);
    c.rect(x + 1, y + 1, TILE - 2, 2, 0xc9a227);
    c.box(x + 3, y + 4, 10, 7, 0xbfe3f0, OUTLINE);
    c.rect(x + 7, y + 6, 2, 2, 0x2b2d42);
    c.rect(x + 2, y + 12, 12, 2, 0x5c1028);
  }
}

// Tileset: 4 columns; ids 0-11 are indoor, 12-63 outdoor, 64 onward furniture for generated interiors. Tile ids (0-based) are listed in docs/art-pipeline.md.
// Transport tiles (ids 352-383): a petrol pump, a parking sign, buses in four liveries, a scooter,
// a small car and the back of an e-rickshaw. Ids 288-351 belong to other branches and stay blank
// here; 368-383 are reserved for transport. Every vehicle faces left, front tile first.
function bus(c, x, y, body, stripe, front) {
  // Box body on two wheels, a row of windows, a destination board on the front tile.
  c.rect(x, y + 2, TILE, 11, body);
  c.rect(x, y + 4, TILE, 4, 0x2f4058);
  for (let i = front ? 5 : 1; i < TILE - 1; i += 4) c.rect(x + i, y + 4, 1, 4, body);
  c.rect(x, y + 9, TILE, 2, stripe);
  c.rect(x, y + 12, TILE, 1, 0x3a3a44);
  if (front) {
    c.rect(x, y + 2, 1, 11, 0x3a3a44);
    c.rect(x + 1, y + 3, 4, 1, 0xf6c445);
    c.rect(x + 1, y + 10, 2, 1, 0xfff4c4);
    wheel(c, x, y, 5, 13, 2);
  } else {
    c.rect(x + TILE - 1, y + 2, 1, 11, 0x3a3a44);
    c.rect(x + TILE - 2, y + 10, 1, 1, 0xd8343a);
    wheel(c, x, y, 10, 13, 2);
  }
  autoOutline(c, x, y);
}
function transportTiles(c, at) {
  // 352 petrol pump: a dispenser with a price window and a hose (overlay, collides).
  {
    const [x, y] = at(352);
    c.rect(x + 4, y + 2, 8, 13, 0xf0f0f0);
    c.rect(x + 4, y + 2, 8, 3, 0x1f6fd1);
    c.rect(x + 5, y + 6, 6, 3, 0x1b1d24);
    c.rect(x + 6, y + 7, 4, 1, 0x7cf08a);
    c.rect(x + 5, y + 10, 6, 1, 0xd8343a);
    c.rect(x + 12, y + 6, 2, 1, 0x2b2d36);
    c.rect(x + 13, y + 7, 1, 5, 0x2b2d36);
    c.rect(x + 3, y + 14, 10, 1, 0x8d99ae);
    autoOutline(c, x, y);
  }
  // 353 fuel price board on a pole: petrol, CNG (overlay, collides).
  {
    const [x, y] = at(353);
    c.rect(x + 7, y + 9, 2, 6, 0x8d99ae);
    c.rect(x + 2, y + 1, 12, 9, 0x1f6fd1);
    c.rect(x + 3, y + 2, 10, 3, 0xf0f0f0);
    c.rect(x + 4, y + 3, 3, 1, 0xd8343a);
    c.rect(x + 9, y + 3, 3, 1, 0xd8343a);
    c.rect(x + 3, y + 6, 10, 3, 0xf0f0f0);
    c.rect(x + 4, y + 7, 3, 1, 0x2e8b57);
    c.rect(x + 9, y + 7, 3, 1, 0x2e8b57);
    autoOutline(c, x, y);
  }
  // 354 parking sign: a blue square with a white P (overlay, collides).
  {
    const [x, y] = at(354);
    c.rect(x + 7, y + 9, 2, 6, 0x8d99ae);
    c.rect(x + 3, y + 1, 10, 9, 0x1f5fbf);
    c.rect(x + 6, y + 3, 1, 5, 0xffffff);
    c.rect(x + 7, y + 3, 3, 1, 0xffffff);
    c.rect(x + 9, y + 4, 1, 1, 0xffffff);
    c.rect(x + 7, y + 5, 3, 1, 0xffffff);
    autoOutline(c, x, y);
  }
  // 355-362 buses, front then back: DTC red AC, cluster orange AC, DTC green CNG, cluster red CNG.
  const liveries = [
    [0xc8102e, 0xf2f2f2],
    [0xf28c28, 0xfff1d6],
    [0x2e8b57, 0xf6d32d],
    [0xb22222, 0x5bc0de],
  ];
  liveries.forEach(([body, stripe], i) => {
    const [fx, fy] = at(355 + i * 2);
    bus(c, fx, fy, body, stripe, true);
    const [bx, by] = at(356 + i * 2);
    bus(c, bx, by, body, stripe, false);
  });
  // 363-364 scooter with its rider in a helmet, front then back.
  {
    const [x, y] = at(363);
    wheel(c, x, y, 5, 12, 3);
    c.rect(x + 3, y + 5, 2, 5, 0x8d99ae);
    c.rect(x + 2, y + 4, 4, 1, 0x2b2d36);
    c.rect(x + 5, y + 9, 11, 3, 0xd8343a);
    c.rect(x + 9, y + 2, 5, 7, 0x3c6fd1);
    c.rect(x + 9, y + 0, 5, 3, 0x2b2d36);
    c.rect(x + 9, y + 1, 1, 1, 0x9ad1ff);
    autoOutline(c, x, y);
    const [bx, by] = at(364);
    wheel(c, bx, by, 9, 12, 3);
    c.rect(bx, by + 8, 11, 4, 0xd8343a);
    c.rect(bx, by + 6, 8, 2, 0x2b2d36);
    c.rect(bx + 12, by + 10, 2, 1, 0x8d99ae);
    autoOutline(c, bx, by);
  }
  // 365-366 small hatchback, front then back.
  {
    const [x, y] = at(365);
    c.rect(x + 1, y + 7, 15, 5, 0xe8e8ee);
    c.rect(x + 6, y + 3, 10, 4, 0xe8e8ee);
    c.rect(x + 7, y + 4, 4, 3, 0x2f4058);
    c.rect(x + 12, y + 4, 4, 3, 0x2f4058);
    c.rect(x + 1, y + 8, 2, 1, 0xfff4c4);
    wheel(c, x, y, 6, 12, 2);
    autoOutline(c, x, y);
    const [bx, by] = at(366);
    c.rect(bx, by + 7, 13, 5, 0xe8e8ee);
    c.rect(bx, by + 3, 9, 4, 0xe8e8ee);
    c.rect(bx + 1, by + 4, 4, 3, 0x2f4058);
    c.rect(bx + 12, by + 8, 1, 1, 0xd8343a);
    wheel(c, bx, by, 9, 12, 2);
    autoOutline(c, bx, by);
  }
  // 367 back of an e-rickshaw: the bench with passengers' knees and a green canopy.
  {
    const [x, y] = at(367);
    c.rect(x, y + 2, 12, 2, 0x2e8b57);
    c.rect(x + 11, y + 4, 1, 6, 0x8d99ae);
    c.rect(x, y + 8, 12, 3, 0x3a8fd1);
    c.rect(x + 2, y + 5, 3, 3, 0xe0a070);
    c.rect(x + 6, y + 5, 3, 3, 0xc98a5a);
    wheel(c, x, y, 7, 12, 3);
    autoOutline(c, x, y);
  }
}

// Life-economy home tiles (ids 384-415): what a PG, a 1RK or a shared flat has in it, the
// inverter, the RO, the cooler and the water cans.
// All original pixel art.
function homeTiles(c, at) {
  // 384 inverter with its battery: a grey box with a green lamp on a black tubular battery (collides).
  {
    const [x, y] = at(384);
    c.box(x + 1, y + 8, 14, 8, 0x26272e, OUTLINE);
    c.rect(x + 3, y + 7, 2, 1, 0xd62828);
    c.rect(x + 11, y + 7, 2, 1, 0x3a86ff);
    c.box(x + 3, y + 1, 10, 7, 0xb8bec9, OUTLINE);
    c.rect(x + 5, y + 3, 4, 2, 0x2b2d42);
    c.set(x + 10, y + 3, 0x2ecc71);
    c.rect(x + 3, y + 11, 10, 1, 0x44475a);
  }
  // 385 RO purifier on the wall: white body, blue tank window, a tap (collides).
  {
    const [x, y] = at(385);
    c.box(x + 3, y + 1, 10, 13, 0xf4f6fb, OUTLINE);
    c.rect(x + 5, y + 3, 6, 5, 0x8ecae6);
    c.rect(x + 5, y + 6, 6, 2, 0x219ebc);
    c.set(x + 11, y + 10, 0x2ecc71);
    c.rect(x + 7, y + 13, 2, 2, 0x9aa1ad);
  }
  // 386 desert cooler: brown body with straw-mat grilles (collides).
  {
    const [x, y] = at(386);
    c.box(x + 1, y + 1, 14, 15, 0x8d6e63, OUTLINE);
    for (let i = 0; i < 3; i++) {
      c.rect(x + 3, y + 3 + i * 4, 10, 3, 0xd4a373);
      c.rect(x + 3, y + 4 + i * 4, 10, 1, 0xb08050);
    }
  }
  // 387 stack of 20 L water cans (collides).
  {
    const [x, y] = at(387);
    for (const [dx, dy] of [
      [1, 8],
      [8, 8],
      [4, 1],
    ]) {
      c.box(x + dx, y + dy, 7, 8, 0x5aa9e6, OUTLINE);
      c.rect(x + dx + 2, y + dy + 1, 3, 1, 0xa9d6f5);
      c.rect(x + dx + 3, y + dy - 1, 1, 1, 0x1d4ed8);
    }
  }
  // 388 bunk bed, top bunk (collides) and 389 bottom bunk (collides).
  {
    const [x, y] = at(388);
    c.box(x, y + 2, TILE, 12, 0x6d4c41, OUTLINE);
    c.rect(x + 2, y + 4, 12, 6, 0xe76f51);
    c.rect(x + 2, y + 4, 4, 3, 0xf4f1de);
    c.rect(x + 1, y + 14, 2, 2, 0x6d4c41);
    c.rect(x + 13, y + 14, 2, 2, 0x6d4c41);
  }
  {
    const [x, y] = at(389);
    c.rect(x + 1, y, 2, 4, 0x6d4c41);
    c.rect(x + 13, y, 2, 4, 0x6d4c41);
    c.box(x, y + 4, TILE, 11, 0x6d4c41, OUTLINE);
    c.rect(x + 2, y + 6, 12, 6, 0x2a9d8f);
    c.rect(x + 2, y + 6, 4, 3, 0xf4f1de);
  }
  // 390 kitchen slab with a two-burner gas stove (collides).
  {
    const [x, y] = at(390);
    c.box(x, y + 4, TILE, 12, 0x6b7280, OUTLINE);
    c.rect(x + 1, y + 5, TILE - 2, 2, 0x9ca3af);
    c.box(x + 2, y + 7, 12, 5, 0x1f2937, OUTLINE);
    c.rect(x + 4, y + 9, 2, 1, 0x3a86ff);
    c.rect(x + 10, y + 9, 2, 1, 0xf77f00);
  }
  // 391 kitchen slab with a steel sink and a dripping tap (collides).
  {
    const [x, y] = at(391);
    c.box(x, y + 4, TILE, 12, 0x6b7280, OUTLINE);
    c.rect(x + 1, y + 5, TILE - 2, 2, 0x9ca3af);
    c.box(x + 3, y + 7, 10, 5, 0xc5cad3, OUTLINE);
    c.rect(x + 7, y + 3, 2, 4, 0x9aa1ad);
    c.set(x + 8, y + 9, 0x8ecae6);
  }
  // 392 sofa, left half, and 393 right half (collide).
  for (const [id, flip] of [
    [392, false],
    [393, true],
  ]) {
    const [x, y] = at(id);
    c.box(x, y + 5, TILE, 10, 0x3d5a80, OUTLINE);
    c.rect(x, y + 3, TILE, 4, 0x293241);
    c.rect(flip ? x + 12 : x, y + 3, 4, 12, 0x293241);
    c.rect(flip ? x + 2 : x + 5, y + 8, 8, 4, 0x98c1d9);
  }
  // 394 PG mess table with a steel thali (collides).
  {
    const [x, y] = at(394);
    c.box(x, y + 5, TILE, 7, 0xa1887f, OUTLINE);
    c.rect(x + 2, y + 12, 2, 4, 0x6d4c41);
    c.rect(x + 12, y + 12, 2, 4, 0x6d4c41);
    c.box(x + 4, y + 6, 8, 5, 0xc5cad3, OUTLINE);
    c.rect(x + 5, y + 7, 2, 2, 0xf4a261);
    c.rect(x + 8, y + 7, 3, 2, 0xffffff);
    c.set(x + 9, y + 9, 0x2a9d8f);
  }
  // 395 study table piled with books (an aspirant's desk) (collides).
  {
    const [x, y] = at(395);
    c.box(x, y + 7, TILE, 6, 0x8d6e63, OUTLINE);
    c.rect(x + 1, y + 13, 2, 3, 0x6d4c41);
    c.rect(x + 13, y + 13, 2, 3, 0x6d4c41);
    const books = [0xd62828, 0x2f8cff, 0xffd23f, 0x2ecc71];
    books.forEach((col, i) => {
      c.rect(x + 2, y + 6 - i * 2, 7, 2, col);
    });
    c.box(x + 10, y + 3, 4, 4, 0xfff3c4, OUTLINE);
  }
  // 396 framed rent agreement on the wall ("11 months") (walkable wall decor).
  {
    const [x, y] = at(396);
    c.box(x + 3, y + 2, 10, 12, 0xfff8e7, OUTLINE);
    for (let i = 0; i < 4; i++) c.rect(x + 5, y + 4 + i * 2, 6, 1, 0x9aa1ad);
    c.rect(x + 9, y + 11, 3, 2, 0xd62828);
  }
  // 397 shoe rack with chappals and office shoes (collides).
  {
    const [x, y] = at(397);
    c.box(x + 1, y + 4, 14, 11, 0x8d6e63, OUTLINE);
    c.rect(x + 2, y + 9, 12, 1, 0x6d4c41);
    c.rect(x + 3, y + 6, 4, 2, 0x1f2937);
    c.rect(x + 9, y + 6, 4, 2, 0x1f2937);
    c.rect(x + 3, y + 11, 4, 2, 0x2a9d8f);
    c.rect(x + 9, y + 11, 4, 2, 0xe76f51);
  }
}

// Bazaars by district, ids 624-655: overlays (transparent around the object) except the ground and awning tiles.
function bazaarTiles(c, at) {
  const W = 0xffffff;
  // 624 export heap: a tarp with a heap of folded export-surplus clothes.
  {
    const [x, y] = at(624);
    c.box(x, y + 12, 16, 4, 0x3a7bd5, OUTLINE);
    const heap = [
      [1, 8, 6, 5, 0xe84a8a],
      [6, 6, 6, 6, 0xffb703],
      [10, 8, 5, 5, 0x4f7cc4],
      [3, 4, 5, 5, 0x2ecc71],
      [8, 3, 5, 5, 0xf4f1de],
      [5, 9, 5, 4, 0xd62828],
    ];
    for (const [hx, hy, w, h, col] of heap) {
      c.box(x + hx, y + hy, w, h, col, OUTLINE);
      c.rect(x + hx + 1, y + hy + 1, w - 2, 1, W);
    }
  }
  // 625 tee board: a pegboard of folded tees under a "Rs 100" card.
  {
    const [x, y] = at(625);
    c.box(x + 1, y + 1, 14, 14, 0xc9a06b, OUTLINE);
    c.box(x + 3, y + 2, 10, 4, 0xfff3b0, OUTLINE);
    c.rect(x + 4, y + 3, 1, 2, 0xd62828);
    c.rect(x + 6, y + 3, 2, 2, 0xd62828);
    c.rect(x + 9, y + 3, 2, 2, 0xd62828);
    const tees = [0xe84a8a, 0x2f7fd9, 0xffb703, 0x2ecc71, 0xb44fd0, 0xf4f1de];
    tees.forEach((col, i) => {
      const tx = 2 + (i % 3) * 4;
      const ty = 7 + Math.floor(i / 3) * 4;
      c.box(x + tx, y + ty, 4, 4, col, OUTLINE);
      c.set(x + tx + 1, y + ty + 1, W);
    });
  }
  // 626 lehenga mannequin: red-and-gold lehenga on a stand.
  {
    const [x, y] = at(626);
    c.box(x + 6, y + 1, 4, 3, 0xd9a07a, OUTLINE);
    c.rect(x + 6, y + 1, 4, 1, 0x2b2d42);
    c.box(x + 5, y + 4, 6, 4, 0xc4161c, OUTLINE);
    c.rect(x + 6, y + 5, 4, 1, 0xf5c542);
    c.box(x + 2, y + 8, 12, 6, 0xc4161c, OUTLINE);
    c.rect(x + 3, y + 9, 10, 1, 0xf5c542);
    c.rect(x + 3, y + 12, 10, 1, 0xf5c542);
    c.rect(x + 7, y + 10, 2, 2, 0xf5c542);
    c.rect(x + 4, y + 4, 1, 3, 0xe84a8a);
    c.rect(x + 11, y + 4, 1, 3, 0xe84a8a);
    c.rect(x + 5, y + 14, 6, 2, OUTLINE);
  }
  // 627 sherwani rack: a rail of long achkans.
  {
    const [x, y] = at(627);
    c.rect(x + 1, y + 1, 14, 1, OUTLINE);
    c.rect(x + 1, y + 2, 14, 1, 0xb8c0cc);
    c.rect(x + 1, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 14, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 1, y + 15, 3, 1, OUTLINE);
    c.rect(x + 12, y + 15, 3, 1, OUTLINE);
    for (const [ix, col, trim] of [
      [2, 0x1f7a6b, 0xf5c542],
      [5, 0x7a1f3d, 0xf5c542],
      [8, 0xf1dca7, 0xb8862f],
      [11, 0x2f4a8c, 0xf4f1de],
    ]) {
      c.box(x + ix, y + 3, 3, 11, col, OUTLINE);
      c.rect(x + ix + 1, y + 4, 1, 9, trim);
      c.set(x + ix + 1, y + 6, OUTLINE);
      c.set(x + ix + 1, y + 9, OUTLINE);
    }
  }
  // 628 accessory wall: phone covers, cables and tempered glass packets.
  {
    const [x, y] = at(628);
    c.box(x + 1, y + 1, 14, 14, 0x3b3f4f, OUTLINE);
    const covers = [0xe84a8a, 0x57d8f0, 0xffd23f, 0x2ecc71, 0xb44fd0, 0xff8a1f, 0xf4f1de, 0x4f7cc4];
    covers.forEach((col, i) => {
      const cx = 2 + (i % 4) * 3;
      const cy = 2 + Math.floor(i / 4) * 4;
      c.rect(x + cx, y + cy, 2, 3, col);
      c.set(x + cx, y + cy, W);
    });
    for (let i = 0; i < 4; i++) {
      c.rect(x + 2 + i * 3, y + 10, 2, 1, i % 2 ? 0xd62828 : W);
      c.set(x + 2 + i * 3, y + 11, 0xaab4c4);
    }
    c.rect(x + 2, y + 13, 12, 1, 0x57d8f0);
    c.rect(x + 2, y + 12, 12, 1, 0xe0e8f4);
  }
  // 629 suit bolts: fabric bolts and dupattas stacked on a takht.
  {
    const [x, y] = at(629);
    c.box(x, y + 12, 16, 4, 0xa9774a, OUTLINE);
    c.rect(x + 1, y + 13, 14, 1, 0xd2a06a);
    const cols = [0xe84a8a, 0x2ecc71, 0xffb703, 0x4f7cc4, 0xb44fd0, 0xff8a1f, 0xd62828];
    for (let i = 0; i < 4; i++) {
      c.box(x + 1 + i * 3, y + 6, 4, 6, cols[i], OUTLINE);
      c.set(x + 2 + i * 3, y + 7, W);
    }
    for (let i = 0; i < 3; i++) {
      c.box(x + 2 + i * 4, y + 1, 4, 5, cols[4 + i], OUTLINE);
      c.set(x + 3 + i * 4, y + 2, W);
    }
    c.rect(x + 12, y + 8, 3, 4, 0xe84a8a);
    c.rect(x + 12, y + 9, 3, 1, 0xf5c542);
  }
  // 630 mehendi stool: a stool, henna cones and a design book.
  {
    const [x, y] = at(630);
    c.box(x + 2, y + 8, 12, 3, 0xb44fd0, OUTLINE);
    c.rect(x + 3, y + 11, 1, 4, OUTLINE);
    c.rect(x + 12, y + 11, 1, 4, OUTLINE);
    c.box(x + 2, y + 4, 5, 4, 0xf4f1de, OUTLINE);
    c.rect(x + 3, y + 5, 3, 1, 0xa0522d);
    c.set(x + 4, y + 6, 0xa0522d);
    for (const cx of [9, 12]) {
      c.rect(x + cx, y + 5, 2, 3, 0x3f7d3a);
      c.set(x + cx, y + 4, 0x3f7d3a);
      c.set(x + cx + 1, y + 4, 0x2b4a22);
      c.set(x + cx + 1, y + 3, 0x6b3b1d);
    }
    c.rect(x + 6, y + 1, 4, 1, 0xa0522d);
    c.set(x + 5, y + 2, 0xa0522d);
    c.set(x + 10, y + 2, 0xa0522d);
  }
  // 631 dahi bhalle cart: a thela with a big steel paraat of dahi bhalle.
  {
    const [x, y] = at(631);
    handCart(c, x, y, 0xc8553d);
    c.box(x + 2, y + 3, 12, 5, 0xc9ccd1, OUTLINE);
    c.rect(x + 3, y + 4, 10, 2, 0xfdf6e3);
    for (const bx of [4, 7, 10]) c.rect(x + bx, y + 4, 2, 1, 0xd9b27a);
    c.set(x + 5, y + 5, 0xd62828);
    c.set(x + 9, y + 5, 0x2f9e44);
    c.rect(x + 12, y + 1, 1, 3, 0x6b7380);
    c.rect(x + 11, y + 1, 3, 1, 0xb8c0cc);
  }
  // 632 spice mounds: cones of chilli, haldi and dhaniya in wide pans.
  {
    const [x, y] = at(632);
    c.box(x, y + 11, 16, 5, 0x8d99ae, OUTLINE);
    c.rect(x + 1, y + 12, 14, 1, 0xc9ccd1);
    for (const [mx, col, hi] of [
      [1, 0xc4161c, 0xe84a3a],
      [6, 0xf2b01e, 0xffd966],
      [11, 0x6b9a2f, 0x9bc94c],
    ]) {
      c.rect(x + mx + 1, y + 9, 3, 2, col);
      c.rect(x + mx, y + 10, 5, 1, col);
      c.rect(x + mx + 2, y + 7, 1, 2, col);
      c.set(x + mx + 2, y + 6, col);
      c.set(x + mx + 2, y + 8, hi);
      c.set(x + mx + 1, y + 10, hi);
    }
    c.rect(x, y + 5, 16, 1, OUTLINE);
  }
  // 633 dry fruit sacks: open gunny sacks of nuts.
  {
    const [x, y] = at(633);
    for (const [sx, nut, hi] of [
      [0, 0xd9a05b, 0xf0c98a],
      [8, 0x8a5a3a, 0xb98258],
    ]) {
      c.box(x + sx, y + 6, 8, 10, 0xc9a96a, OUTLINE);
      c.rect(x + sx + 1, y + 10, 6, 1, 0xa8884c);
      c.rect(x + sx + 1, y + 13, 6, 1, 0xa8884c);
      c.rect(x + sx + 1, y + 6, 6, 2, nut);
      for (const dx of [1, 3, 5]) c.set(x + sx + dx, y + 5, nut);
      c.set(x + sx + 2, y + 6, hi);
      c.set(x + sx + 5, y + 7, hi);
      c.set(x + sx + 4, y + 4, hi);
    }
    c.set(x + 3, y + 4, 0x6b7f2a);
    c.set(x + 11, y + 4, 0xd62828);
  }
  // 634 silver counter: a glass counter of payal and rings.
  {
    const [x, y] = at(634);
    c.box(x, y + 7, 16, 9, 0x6b3b1d, OUTLINE);
    c.box(x + 1, y + 2, 14, 7, 0xcfe9f5, OUTLINE);
    c.rect(x + 2, y + 3, 12, 1, W);
    for (let i = 0; i < 4; i++) {
      c.rect(x + 3 + i * 3, y + 5, 2, 1, 0xdfe4ec);
      c.set(x + 3 + i * 3, y + 6, 0x9aa3b0);
      c.set(x + 4 + i * 3, y + 7, 0xdfe4ec);
    }
    c.rect(x + 2, y + 10, 12, 1, 0xa0522d);
    c.rect(x + 7, y + 12, 2, 2, 0xf5c542);
  }
  // 635 kinari reels: reels of gota, zari and lace hanging in a row.
  {
    const [x, y] = at(635);
    c.rect(x, y + 1, 16, 1, OUTLINE);
    c.rect(x, y + 2, 16, 1, 0xa9774a);
    for (const [rx, col, tail] of [
      [1, 0xf5c542, 7],
      [5, 0xe84a8a, 10],
      [9, 0x2ecc71, 6],
      [13, 0xb44fd0, 9],
    ]) {
      c.rect(x + rx, y + 3, 2, 1, OUTLINE);
      c.rect(x + rx - 1, y + 4, 4, 3, col);
      c.rect(x + rx - 1, y + 4, 4, 1, W);
      c.rect(x + rx - 1, y + 7, 4, 1, OUTLINE);
      c.rect(x + rx, y + 8, 2, tail, col);
      c.set(x + rx, y + 9, 0xf5c542);
      c.set(x + rx + 1, y + 11, 0xf5c542);
      c.set(x + rx, y + 8 + tail, 0xf5c542);
    }
  }
  // 636 paratha tawa: a big iron tawa on a flame with parathas.
  {
    const [x, y] = at(636);
    c.box(x + 1, y + 9, 14, 7, 0x5a5f6b, OUTLINE);
    c.rect(x + 3, y + 11, 3, 3, 0xff8a1f);
    c.rect(x + 4, y + 12, 1, 2, 0xffd23f);
    c.rect(x + 10, y + 11, 3, 3, 0xff8a1f);
    c.rect(x + 11, y + 12, 1, 2, 0xffd23f);
    c.box(x + 1, y + 5, 14, 5, 0x2b2d36, OUTLINE);
    c.box(x + 3, y + 3, 5, 4, 0xe5b25d, OUTLINE);
    c.rect(x + 4, y + 4, 2, 1, 0xf5d28f);
    c.set(x + 6, y + 5, 0xa8661f);
    c.box(x + 9, y + 4, 5, 4, 0xd9a14a, OUTLINE);
    c.set(x + 11, y + 5, 0xa8661f);
    c.set(x + 5, y + 1, 0xe0e0e0);
    c.set(x + 11, y + 2, 0xe0e0e0);
  }
  // 637 jalebi kadhai: a kadhai of oil, the orange coil going in.
  {
    const [x, y] = at(637);
    c.box(x, y + 10, 16, 6, 0x5a5f6b, OUTLINE);
    c.rect(x + 3, y + 12, 3, 3, 0xff8a1f);
    c.rect(x + 10, y + 12, 3, 3, 0xff8a1f);
    c.box(x + 1, y + 5, 14, 6, 0x2b2d36, OUTLINE);
    c.rect(x + 2, y + 6, 12, 2, 0xe6a017);
    for (const jx of [3, 7, 11]) {
      c.rect(x + jx, y + 6, 3, 1, 0xff7a00);
      c.set(x + jx + 1, y + 7, 0xff7a00);
    }
    c.rect(x + 11, y + 1, 1, 4, 0xe6e6e6);
    c.rect(x + 10, y + 1, 3, 1, 0xf4f1de);
    c.set(x + 9, y + 3, 0xff7a00);
    c.set(x + 8, y + 4, 0xff7a00);
  }
  // 638 jhumka board: a board of hanging jhumkas.
  {
    const [x, y] = at(638);
    c.box(x + 1, y + 1, 14, 14, 0x2a3a6b, OUTLINE);
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 4; i++) {
        const jx = 3 + i * 3;
        const jy = 2 + r * 4;
        const col = [0xf5c542, 0xdfe4ec, 0xe84a8a, 0x2ecc71][(i + r) % 4];
        c.set(x + jx, y + jy, 0xf5c542);
        c.rect(x + jx - 1, y + jy + 1, 3, 2, col);
        c.set(x + jx, y + jy + 3, W);
      }
    }
  }
  // 639 bag stack: embroidered bags and jholas.
  {
    const [x, y] = at(639);
    const bags = [
      [0, 9, 8, 7, 0xd62828, 0xf5c542],
      [8, 9, 8, 7, 0x2f7fd9, 0xf4f1de],
      [3, 3, 8, 6, 0x2ecc71, 0xffb703],
    ];
    for (const [bx, by, w, h, col, st] of bags) {
      c.box(x + bx, y + by, w, h, col, OUTLINE);
      c.rect(x + bx + 1, y + by + 2, w - 2, 1, st);
      c.set(x + bx + 2, y + by + 4, st);
      c.set(x + bx + 4, y + by + 4, W);
      c.set(x + bx + 6, y + by + 4, st);
    }
    c.rect(x + 5, y + 1, 1, 2, OUTLINE);
    c.rect(x + 8, y + 1, 1, 2, OUTLINE);
    c.rect(x + 5, y + 1, 4, 1, OUTLINE);
  }
  // 640 prayer flag stall: a stall with prayer flags strung over it.
  {
    const [x, y] = at(640);
    const flags = [0x2f7fd9, W, 0xd62828, 0x2ecc71, 0xffd23f];
    c.rect(x, y, 16, 1, OUTLINE);
    for (let i = 0; i < 5; i++) {
      c.rect(x + 1 + i * 3, y + 1, 2, 3, flags[i]);
      c.set(x + 1 + i * 3, y + 4, OUTLINE);
    }
    c.rect(x, y + 6, 1, 5, OUTLINE);
    c.rect(x + 15, y + 6, 1, 5, OUTLINE);
    for (let i = 0; i < 5; i++) {
      c.rect(x + 2 + i * 2, y + 8, 2, 2, [0xd62828, 0xffb703, 0x2f7fd9][i % 3]);
      c.set(x + 2 + i * 2, y + 8, W);
    }
    c.box(x, y + 10, TILE, 6, 0xa9774a, OUTLINE);
    c.rect(x + 1, y + 11, 14, 1, 0xd2a06a);
    c.rect(x + 1, y + 14, 14, 1, 0x7d5632);
  }
  // 641 laptop counter: laptops with price slips.
  {
    const [x, y] = at(641);
    c.box(x, y + 11, 16, 5, 0x8d99ae, OUTLINE);
    c.rect(x + 1, y + 12, 14, 1, 0xc9ccd1);
    for (const lx of [1, 9]) {
      c.box(x + lx, y + 3, 6, 6, 0x2b2d42, OUTLINE);
      c.rect(x + lx + 1, y + 4, 4, 4, 0x57d8f0);
      c.rect(x + lx + 1, y + 4, 4, 1, W);
      c.rect(x + lx - 1, y + 9, 8, 2, 0xb8c0cc);
      c.rect(x + lx - 1, y + 9, 8, 1, OUTLINE);
    }
    c.rect(x + 7, y + 8, 2, 3, 0xfff3b0);
    c.set(x + 7, y + 9, 0xd62828);
    c.set(x + 8, y + 9, 0xd62828);
  }
  // 642 repair bench: an open laptop and a soldering iron.
  {
    const [x, y] = at(642);
    c.box(x, y + 9, 16, 7, 0x6b4a2f, OUTLINE);
    c.rect(x + 1, y + 10, 14, 1, 0x8d6a45);
    c.box(x + 1, y + 2, 7, 6, 0x2b2d42, OUTLINE);
    c.rect(x + 2, y + 3, 5, 4, 0x2e9e6a);
    c.set(x + 3, y + 4, W);
    c.rect(x + 1, y + 8, 8, 1, 0xb8c0cc);
    c.rect(x + 10, y + 8, 5, 1, 0x3a3d4a);
    c.rect(x + 10, y + 7, 1, 1, 0xd62828);
    c.rect(x + 11, y + 6, 1, 1, 0x3a3d4a);
    c.rect(x + 12, y + 5, 1, 1, 0xf5c542);
    c.set(x + 13, y + 4, 0xff8a1f);
    c.set(x + 14, y + 3, 0xe0e0e0);
    c.rect(x + 11, y + 12, 3, 2, 0x2ecc71);
    c.set(x + 12, y + 12, 0xf5c542);
  }
  // 643 refurb stack: refurbished laptops and boxed keyboards.
  {
    const [x, y] = at(643);
    c.box(x + 1, y + 11, 14, 5, 0xb8c0cc, OUTLINE);
    c.rect(x + 2, y + 12, 12, 1, W);
    c.box(x + 2, y + 8, 12, 4, 0x6b7380, OUTLINE);
    c.rect(x + 3, y + 9, 10, 1, 0xa0a8b6);
    c.box(x + 3, y + 5, 10, 4, 0xc9a06b, OUTLINE);
    c.rect(x + 4, y + 6, 4, 2, 0xfff3b0);
    for (let i = 0; i < 4; i++) c.set(x + 9 + (i % 2) * 2, y + 6 + (i >> 1), OUTLINE);
    c.box(x + 4, y + 2, 8, 3, 0x2b2d42, OUTLINE);
    c.rect(x + 5, y + 3, 6, 1, 0x57d8f0);
  }
  // 644 kurti rack: kurtis and kids' clothes on a rail.
  {
    const [x, y] = at(644);
    c.rect(x + 1, y + 1, 14, 1, OUTLINE);
    c.rect(x + 1, y + 2, 14, 1, 0xb8c0cc);
    c.rect(x + 1, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 14, y + 3, 1, 12, 0x6b7380);
    c.rect(x + 1, y + 15, 3, 1, OUTLINE);
    c.rect(x + 12, y + 15, 3, 1, OUTLINE);
    for (const [ix, h, col, hi] of [
      [2, 10, 0xf06ba8, 0xffd23f],
      [5, 10, 0x2ecc71, 0xf4f1de],
      [8, 5, 0xffb703, 0xd62828],
      [11, 5, 0x57a5e0, W],
    ]) {
      c.box(x + ix, y + 3, 3, h, col, OUTLINE);
      c.rect(x + ix + 1, y + 4, 1, 2, hi);
      if (h === 10) c.rect(x + ix + 1, y + 9, 1, 1, hi);
    }
  }
  // 645 cafe parasol: a cafe table under a parasol.
  {
    const [x, y] = at(645);
    for (let i = 0; i < 16; i++) {
      const edge = Math.abs(i - 7.5);
      const top = 1 + Math.floor(edge / 3);
      c.rect(x + i, y + top, 1, 5 - Math.floor(edge / 3), Math.floor(i / 3) % 2 ? W : 0xe0342e);
      c.set(x + i, y + top, OUTLINE);
    }
    c.rect(x + 1, y + 6, 14, 1, OUTLINE);
    c.rect(x + 7, y + 7, 2, 6, 0x6b7380);
    c.box(x + 3, y + 9, 10, 2, 0xf4f1de, OUTLINE);
    c.rect(x + 5, y + 8, 2, 1, 0xa0522d);
    c.rect(x + 9, y + 8, 2, 1, 0xf4f1de);
    c.rect(x + 7, y + 11, 2, 3, 0x6b7380);
    c.rect(x + 5, y + 14, 6, 1, OUTLINE);
  }
  // 646 stone floor: Old Delhi's worn stone paving with grout and wear.
  {
    const [x, y] = at(646);
    c.rect(x, y, TILE, TILE, 0xb3aa9a);
    speckle(c, x, y, 0xa39a8a, 0.18, 646);
    speckle(c, x, y, 0xc4bcad, 0.1, 647);
    for (const j of [0, 8]) c.rect(x, y + j, TILE, 1, 0x8b8272);
    for (const [i, j] of [
      [5, 0],
      [12, 8],
    ])
      c.rect(x + i, y + j, 1, 8, 0x8b8272);
    c.set(x + 9, y + 4, 0xd9d2c4);
    c.set(x + 2, y + 12, 0x7c7466);
  }
  // 647 brick floor: patched brick-and-concrete lanes.
  {
    const [x, y] = at(647);
    c.rect(x, y, TILE, TILE, 0xb5573b);
    speckle(c, x, y, 0x9e4a31, 0.15, 648);
    speckle(c, x, y, 0xc96a4c, 0.1, 649);
    for (const j of [0, 4, 8, 12]) c.rect(x, y + j, TILE, 1, 0x7a3b2a);
    for (const [j, i] of [
      [0, 3],
      [4, 11],
      [8, 3],
      [12, 11],
    ])
      c.rect(x + i, y + j, 1, 4, 0x7a3b2a);
    c.rect(x + 8, y + 9, 8, 7, 0x9a9a98);
    speckle(c, x + 8, y + 9, 0x868684, 0.2, 650, 7);
    c.rect(x + 8, y + 9, 8, 1, 0x7c7c7a);
    c.rect(x + 8, y + 9, 1, 7, 0x7c7c7a);
  }
  // 648 tile floor: Galleria's clean square tiles.
  {
    const [x, y] = at(648);
    c.rect(x, y, TILE, TILE, 0xe8e2d4);
    for (const [i, j, col] of [
      [0, 0, 0xe8e2d4],
      [8, 8, 0xe8e2d4],
      [8, 0, 0xd8d0be],
      [0, 8, 0xd8d0be],
    ])
      c.rect(x + i, y + j, 8, 8, col);
    c.rect(x, y + 7, TILE, 1, 0xbdb4a0);
    c.rect(x + 7, y, 1, TILE, 0xbdb4a0);
    c.rect(x, y + 15, TILE, 1, 0xbdb4a0);
    c.rect(x + 15, y, 1, TILE, 0xbdb4a0);
    c.rect(x + 1, y + 1, 3, 1, W);
    c.rect(x + 9, y + 9, 3, 1, W);
  }
  // 649 blue tarp awning on bamboo (Sarojini).
  {
    const [x, y] = at(649);
    c.rect(x, y + 1, TILE, 5, 0x2f7fd9);
    for (let i = 0; i < TILE; i += 5) c.rect(x + i, y + 1, 1, 5, 0x1f5fb0);
    c.rect(x, y + 2, TILE, 1, 0x57a5e0);
    c.rect(x, y, TILE, 1, 0xc9a06b);
    c.rect(x, y + 6, TILE, 1, OUTLINE);
    for (const i of [3, 8, 13]) {
      c.set(x + i, y + 7, 0x2f7fd9);
      c.set(x + i, y + 8, OUTLINE);
    }
    c.rect(x, y + 6, 1, 6, 0xc9a06b);
    c.rect(x + 15, y + 6, 1, 6, 0xc9a06b);
    c.rect(x + 7, y + 9, 2, 1, 0xd62828);
  }
  // 650 wedding awning: maroon with gold trim.
  {
    const [x, y] = at(650);
    for (let i = 0; i < TILE; i++) c.rect(x + i, y + 1, 1, 5, Math.floor(i / 3) % 2 ? 0x8a1538 : 0x6e0f2c);
    c.rect(x, y, TILE, 1, OUTLINE);
    c.rect(x, y + 1, TILE, 1, 0xf5c542);
    c.rect(x, y + 5, TILE, 1, 0xf5c542);
    for (let i = 0; i < TILE; i++) {
      const drop = i % 4 === 1 || i % 4 === 2 ? 1 : 0;
      if (drop) c.set(x + i, y + 6, 0xf5c542);
      c.set(x + i, y + 6 + drop, OUTLINE);
    }
    for (const i of [2, 8, 14]) c.set(x + i, y + 3, 0xf5c542);
    for (const i of [5, 11]) c.rect(x + i, y + 3, 1, 1, 0xffe08a);
  }
  // 651 saffron-striped awning.
  {
    const [x, y] = at(651);
    awning(c, x, y, 0xff8c1a, 0xf4f1de);
    for (let i = 0; i < TILE; i++) if (Math.floor(i / 3) % 2 === 0) c.set(x + i, y + 4, 0xe06a00);
    c.rect(x, y + 5, TILE, 1, 0xffc66d);
  }
  // 652 prayer-flag-striped awning.
  {
    const [x, y] = at(652);
    const cols = [0x2f7fd9, W, 0xd62828, 0x2ecc71, 0xffd23f];
    for (let i = 0; i < TILE; i++) c.rect(x + i, y + 1, 1, 5, cols[Math.floor(i / 3) % 5]);
    c.rect(x, y, TILE, 1, OUTLINE);
    for (let i = 0; i < TILE; i++) {
      const drop = i % 4 === 1 || i % 4 === 2 ? 1 : 0;
      if (drop) c.set(x + i, y + 6, cols[Math.floor(i / 3) % 5]);
      c.set(x + i, y + 6 + drop, OUTLINE);
    }
    c.rect(x, y + 1, TILE, 1, 0xf4f1de);
    c.set(x + 7, y + 3, OUTLINE);
    c.set(x + 8, y + 3, OUTLINE);
  }
  // 653 loaded thela: a porter's cart stacked with sacks.
  {
    const [x, y] = at(653);
    c.box(x + 1, y + 8, 14, 5, 0x8a5a3a, OUTLINE);
    c.rect(x + 2, y + 9, 12, 1, 0xb98258);
    wheel(c, x, y, 4, 13, 2);
    wheel(c, x, y, 12, 13, 2);
    for (const [sx, sy, w, h] of [
      [2, 3, 6, 6],
      [8, 4, 6, 5],
      [4, 0, 6, 4],
    ]) {
      c.box(x + sx, y + sy, w, h, 0xd2b277, OUTLINE);
      c.rect(x + sx + 1, y + sy + 1, w - 2, 1, 0xe8cf9a);
    }
    c.rect(x + 4, y + 6, 2, 1, 0xa8884c);
    c.rect(x + 10, y + 6, 2, 1, 0xa8884c);
    c.rect(x + 14, y + 6, 2, 1, OUTLINE);
  }
  // 654 price board: a hand-painted board on a stand.
  {
    const [x, y] = at(654);
    c.rect(x + 3, y + 11, 1, 5, OUTLINE);
    c.rect(x + 12, y + 11, 1, 5, OUTLINE);
    c.box(x + 1, y + 2, 14, 10, 0xf5e6a8, OUTLINE);
    c.rect(x + 2, y + 3, 12, 1, 0xd62828);
    for (const [bx, col] of [
      [3, 0x2f7fd9],
      [7, 0x2e9e6a],
      [11, 0xb44fd0],
    ]) {
      c.rect(x + bx, y + 5, 3, 1, col);
      c.rect(x + bx, y + 7, 3, 1, col);
      c.rect(x + bx, y + 9, 3, 1, col);
      c.set(x + bx, y + 6, col);
      c.set(x + bx + 2, y + 8, col);
    }
    c.rect(x + 7, y + 1, 2, 1, OUTLINE);
  }
  // 655 sack pile: sacks stacked at a wholesaler's door.
  {
    const [x, y] = at(655);
    for (const [sx, sy, w, h] of [
      [0, 9, 8, 7],
      [8, 9, 8, 7],
      [4, 3, 8, 7],
    ]) {
      c.box(x + sx, y + sy, w, h, 0xd2b277, OUTLINE);
      c.rect(x + sx + 1, y + sy + 1, w - 2, 1, 0xe8cf9a);
      c.rect(x + sx + 1, y + sy + h - 2, w - 2, 1, 0xa8884c);
    }
    c.rect(x + 6, y + 5, 4, 1, 0xd62828);
    c.rect(x + 2, y + 11, 3, 1, 0x2f7fd9);
    c.rect(x + 10, y + 11, 3, 1, 0x2e9e6a);
    c.set(x + 5, y + 4, 0xa8884c);
    c.set(x + 10, y + 4, 0xa8884c);
  }
}

// Delhi Passport stamps (ids 736-751): small original icons the passport book shows inside its
// postmark rings (overlays, transparent around the drawing). See src/shared/passport/stamps.ts.
function passportTiles(c, at) {
  const INK = OUTLINE;
  // 736 a metro train, head on: steel body, dark windscreen, red band, two lamps.
  {
    const [x, y] = at(736);
    c.box(x + 3, y + 1, 10, 13, 0xdfe3e8, INK);
    c.rect(x + 4, y + 3, 8, 4, 0x2b4a6f);
    c.rect(x + 5, y + 4, 2, 1, 0x7fb3e0);
    c.rect(x + 4, y + 8, 8, 1, 0xe63946);
    c.set(x + 5, y + 11, 0xf4d35e);
    c.set(x + 10, y + 11, 0xf4d35e);
    c.rect(x + 7, y + 10, 2, 2, 0x8d99ae);
    c.rect(x + 4, y + 14, 2, 1, INK);
    c.rect(x + 10, y + 14, 2, 1, INK);
    c.rect(x + 2, y + 15, 12, 1, 0x8d99ae);
  }
  // 737 the end of the line: two rails running into a red-and-white buffer stop.
  {
    const [x, y] = at(737);
    c.rect(x + 1, y + 10, 14, 1, 0x8d99ae);
    c.rect(x + 1, y + 13, 14, 1, 0x8d99ae);
    for (const sx of [2, 6, 10]) c.rect(x + sx, y + 9, 1, 6, 0x7a5a42);
    c.box(x + 9, y + 3, 6, 7, 0xe63946, INK);
    c.rect(x + 10, y + 5, 4, 1, 0xf4f1de);
    c.rect(x + 10, y + 7, 4, 1, 0xf4f1de);
    c.box(x + 7, y + 5, 3, 3, 0xf4d35e, INK);
  }
  // 738 a Namo Bharat train: a long sloped nose, blue body, red stripe.
  {
    const [x, y] = at(738);
    c.box(x + 1, y + 4, 14, 9, 0x1d4e89, INK);
    c.rect(x + 2, y + 5, 7, 3, 0x9ad1f5);
    c.rect(x + 10, y + 5, 4, 3, 0x9ad1f5);
    c.rect(x + 2, y + 9, 12, 1, 0xd62828);
    c.rect(x + 1, y + 3, 4, 1, INK);
    c.set(x + 13, y + 11, 0xf4d35e);
    c.rect(x + 3, y + 13, 2, 1, INK);
    c.rect(x + 11, y + 13, 2, 1, INK);
    c.rect(x, y + 14, 16, 1, 0x8d99ae);
  }
  // 739 a steel thali: katoris of dal, sabzi and raita around a roti.
  {
    const [x, y] = at(739);
    disc(c, x, y, 8, 8, 7, INK);
    disc(c, x, y, 8, 8, 6, 0xc9ccd1);
    disc(c, x, y, 8, 8, 5, 0xdfe3e8);
    disc(c, x, y, 5, 6, 2, 0xf4a261);
    disc(c, x, y, 11, 6, 2, 0x52b788);
    disc(c, x, y, 8, 11, 2, 0xf8f9fa);
    c.set(x + 8, y + 11, 0x90be6d);
    c.rect(x + 7, y + 6, 2, 1, 0xd4a373);
  }
  // 740 momos in a bamboo steamer, with a dab of red chutney.
  {
    const [x, y] = at(740);
    c.box(x + 1, y + 8, 14, 6, 0xc68b59, INK);
    c.rect(x + 2, y + 10, 12, 1, 0xa0693c);
    for (const mx of [3, 7, 11]) {
      c.box(x + mx, y + 4, 4, 5, 0xf8f4ec, INK);
      c.set(x + mx + 1, y + 4, 0xdcd3c3);
      c.set(x + mx + 2, y + 5, 0xdcd3c3);
    }
    disc(c, x, y, 13, 2, 1, 0xd62828);
  }
  // 741 seekh kebabs on two skewers, with onion rings and a lemon wedge.
  {
    const [x, y] = at(741);
    for (const sy of [4, 9]) {
      c.rect(x + 1, y + sy + 1, 14, 1, 0x8d99ae);
      c.box(x + 3, y + sy, 10, 3, 0x8b4513, INK);
      c.set(x + 5, y + sy + 1, 0xb5651d);
      c.set(x + 9, y + sy + 1, 0xb5651d);
    }
    c.box(x + 2, y + 13, 4, 3, 0xe0aaff, INK);
    c.set(x + 3, y + 14, 0xf8f4ec);
    c.box(x + 10, y + 13, 4, 3, 0xf4d35e, INK);
  }
  // 742 a paratha, crisp spots and all, under a big cube of white butter.
  {
    const [x, y] = at(742);
    disc(c, x, y, 8, 9, 6, INK);
    disc(c, x, y, 8, 9, 5, 0xe9b44c);
    for (const [px, py] of [
      [5, 8],
      [10, 11],
      [7, 12],
      [11, 7],
      [6, 10],
    ])
      c.set(x + px, y + py, 0xa66a1f);
    c.box(x + 7, y + 3, 5, 4, 0xfffdf5, INK);
    c.rect(x + 8, y + 4, 3, 1, 0xffffff);
  }
  // 743 chaat in a leaf dona: papdi, curd, chutneys and pomegranate.
  {
    const [x, y] = at(743);
    c.rect(x + 2, y + 8, 12, 1, INK);
    c.rect(x + 3, y + 9, 10, 3, 0x6a994e);
    c.rect(x + 4, y + 12, 8, 1, 0x6a994e);
    c.rect(x + 3, y + 13, 10, 1, INK);
    c.rect(x + 3, y + 5, 10, 3, 0xf8f4ec);
    c.rect(x + 4, y + 4, 8, 1, 0xe9c46a);
    for (const [px, py] of [
      [5, 6],
      [9, 5],
      [11, 7],
    ])
      c.set(x + px, y + py, 0x8b2c1a);
    for (const [px, py] of [
      [7, 6],
      [10, 6],
    ])
      c.set(x + px, y + py, 0x52b788);
    c.set(x + 6, y + 5, 0xd62828);
  }
  // 744 India Gate: the sandstone arch with its cornice and the bowl on top.
  {
    const [x, y] = at(744);
    c.box(x + 2, y + 4, 12, 11, 0xd9a066, INK);
    c.rect(x + 1, y + 3, 14, 2, 0xb5793f);
    c.box(x + 5, y + 1, 6, 3, 0xd9a066, INK);
    c.rect(x + 6, y + 8, 4, 7, 0x5c3d2e);
    c.rect(x + 7, y + 7, 2, 1, 0x5c3d2e);
    c.rect(x + 3, y + 6, 10, 1, 0xb5793f);
    c.rect(x + 1, y + 15, 14, 1, 0x8d99ae);
  }
  // 745 a minaret: a tall red sandstone tower in fluted storeys with balconies.
  {
    const [x, y] = at(745);
    c.box(x + 6, y + 1, 4, 5, 0xc1666b, INK);
    c.box(x + 5, y + 5, 6, 5, 0xb5524f, INK);
    c.box(x + 4, y + 9, 8, 6, 0xa44a3f, INK);
    for (const by of [5, 9]) c.rect(x + 3, y + by, 10, 1, 0xf4f1de);
    c.rect(x + 7, y + 11, 2, 1, 0x7a2e2a);
    c.rect(x + 7, y + 7, 2, 1, 0x7a2e2a);
    c.rect(x + 2, y + 15, 12, 1, 0x8d99ae);
  }
  // 746 a white lotus of petals on blue water.
  {
    const [x, y] = at(746);
    c.rect(x + 1, y + 13, 14, 2, 0x4cc9f0);
    c.rect(x + 3, y + 14, 3, 1, 0x90e0ef);
    const W = 0xf8f9fa;
    c.box(x + 6, y + 2, 4, 11, W, INK);
    c.box(x + 3, y + 5, 4, 8, W, INK);
    c.box(x + 9, y + 5, 4, 8, W, INK);
    c.box(x + 1, y + 9, 3, 4, W, INK);
    c.box(x + 12, y + 9, 3, 4, W, INK);
    c.rect(x + 7, y + 4, 2, 6, 0xdee2e6);
  }
  // 747 a Mughal dome: white marble dome with a finial over a red arched base.
  {
    const [x, y] = at(747);
    disc(c, x, y, 8, 7, 4, INK);
    disc(c, x, y, 8, 7, 3, 0xf8f4ec);
    c.rect(x + 8, y + 1, 1, 2, 0xe9c46a);
    c.box(x + 2, y + 9, 12, 6, 0xb5524f, INK);
    for (const ax of [4, 7, 10]) c.rect(x + ax, y + 11, 2, 4, 0x5c3d2e);
    c.rect(x + 3, y + 10, 10, 1, 0xf4f1de);
    c.rect(x + 1, y + 15, 14, 1, 0x8d99ae);
  }
  // 748 a rupee note: green paper, a big ₹ and a corner number.
  {
    const [x, y] = at(748);
    c.box(x + 1, y + 4, 14, 9, 0x95d5b2, INK);
    c.rect(x + 2, y + 5, 12, 1, 0xb7e4c7);
    // ₹: two bars, a bowl and a leg.
    c.rect(x + 5, y + 6, 5, 1, 0x1b4332);
    c.rect(x + 5, y + 8, 5, 1, 0x1b4332);
    c.set(x + 9, y + 7, 0x1b4332);
    c.set(x + 7, y + 9, 0x1b4332);
    c.set(x + 8, y + 10, 0x1b4332);
    c.set(x + 9, y + 11, 0x1b4332);
    disc(c, x, y, 12, 10, 1, 0x52b788);
  }
  // 749 a gold star medal on a ribbon: a promotion, a year in Delhi.
  {
    const [x, y] = at(749);
    c.rect(x + 5, y, 2, 5, 0xe63946);
    c.rect(x + 9, y, 2, 5, 0x1d4e89);
    const G = 0xf4c430;
    disc(c, x, y, 8, 10, 5, INK);
    disc(c, x, y, 8, 10, 4, G);
    c.rect(x + 7, y + 7, 2, 7, 0xfff3b0);
    c.rect(x + 5, y + 9, 6, 2, 0xfff3b0);
    c.set(x + 8, y + 10, 0xe9a100);
  }
  // 750 a clay diya with its flame.
  {
    const [x, y] = at(750);
    c.rect(x + 2, y + 10, 12, 1, INK);
    c.rect(x + 2, y + 11, 12, 2, 0xc8553d);
    c.rect(x + 4, y + 13, 8, 1, 0xa0412d);
    c.rect(x + 5, y + 14, 6, 1, INK);
    c.rect(x + 3, y + 11, 10, 1, 0xe76f51);
    c.rect(x + 7, y + 3, 2, 6, 0xf4a261);
    c.rect(x + 7, y + 5, 2, 3, 0xffd166);
    c.set(x + 8, y + 2, 0xf4a261);
    c.set(x + 8, y + 9, INK);
  }
  // 751 two friends shoulder to shoulder, one in a kurta, one in a tee.
  {
    const [x, y] = at(751);
    disc(c, x, y, 5, 4, 2, 0xc68b59);
    disc(c, x, y, 11, 4, 2, 0x8d5524);
    c.rect(x + 3, y + 2, 4, 1, 0x2b2d42);
    c.rect(x + 9, y + 2, 4, 1, 0x2b2d42);
    c.box(x + 2, y + 7, 6, 8, 0xf4a261, INK);
    c.box(x + 8, y + 7, 6, 8, 0x4f7cc4, INK);
    c.rect(x + 5, y + 8, 1, 4, 0xe76f51);
    c.rect(x + 7, y + 9, 2, 1, 0xc68b59);
  }
}

const TILE_COUNT = 752;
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
  zoneTiles(c, at);
  boothTiles(c, at);
  districtTiles(c, at);
  mallTiles(c, at);
  seasonTiles(c, at);
  transportTiles(c, at);
  mallShopTiles(c, at);
  socialTiles(c, at);
  homeTiles(c, at);
  walkTiles(c, at);
  officeLifeTiles(c, at);
  bazaarTiles(c, at);
  passportTiles(c, at);
  return c;
}

// 528-559: walking links between streets (an opening in the wall, a green direction board) and
// India Gate's Thandi Sadak ice-cream cart, with the brand's own emblem (never a real logo).
function walkTiles(c, at) {
  // 528 a gap in the boundary wall, paved through, with a bollard either side and footprints.
  {
    const [x, y] = at(528);
    c.rect(x, y, TILE, TILE, 0xcfc6b4);
    for (let j = 0; j < TILE; j += 4) c.rect(x, y + j, TILE, 1, 0xb9ae98);
    for (let j = 0; j < TILE; j += 8) {
      c.rect(x + 5, y + j, 1, 4, 0xb9ae98);
      c.rect(x + 11, y + j + 4, 1, 4, 0xb9ae98);
    }
    for (const bx of [0, 13]) {
      c.box(x + bx, y + 2, 3, 12, 0xf4f1de, OUTLINE);
      c.rect(x + bx + 1, y + 5, 1, 2, 0xd62828);
    }
    for (const [fx, fy] of [
      [6, 3],
      [9, 6],
      [6, 9],
      [9, 12],
    ])
      c.rect(x + fx, y + fy, 2, 2, 0x8d7b62);
  }
  // 529 a green Delhi direction board on two grey poles, white text lines.
  {
    const [x, y] = at(529);
    for (const px of [3, 12]) c.rect(x + px, y + 9, 1, 7, 0x6b7280);
    c.box(x, y + 1, TILE, 9, 0x0b7a4b, 0xf4f1de);
    c.rect(x + 2, y + 3, 7, 1, 0xf4f1de);
    c.rect(x + 2, y + 6, 5, 1, 0xf4f1de);
    // No arrow on the board itself: the label over the exit says which way.
    c.rect(x + 10, y + 3, 4, 1, 0xf4f1de);
    c.rect(x + 9, y + 6, 5, 1, 0xf4f1de);
  }
  // 530 Thandi Sadak cart: a white ice box on a tricycle, red band, a blue sun-shade, and the
  // brand's emblem (a white snowflake on a blue disc) on the side.
  {
    const [x, y] = at(530);
    c.box(x + 2, y, 12, 3, 0x2563eb, OUTLINE);
    c.rect(x + 4, y + 1, 8, 1, 0x60a5fa);
    c.rect(x + 7, y + 3, 1, 2, OUTLINE);
    c.box(x + 1, y + 5, 14, 7, 0xfafafa, OUTLINE);
    c.rect(x + 2, y + 10, 12, 1, 0xd62828);
    c.box(x + 3, y + 6, 5, 4, 0x1d4ed8, OUTLINE);
    c.set(x + 5, y + 7, 0xffffff);
    c.set(x + 5, y + 8, 0xffffff);
    c.set(x + 4, y + 7, 0xffffff);
    c.set(x + 6, y + 8, 0xffffff);
    c.rect(x + 9, y + 7, 4, 1, 0xd62828);
    c.rect(x + 9, y + 9, 3, 1, 0xd62828);
    for (const wx of [2, 11]) {
      c.box(x + wx, y + 12, 4, 4, 0x374151, OUTLINE);
      c.set(x + wx + 1, y + 13, 0x9ca3af);
    }
  }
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

// Animal sheets: same 3x4 layout as person(). Left and right rows share one drawing, mirrored.
const ANIMALS = {
  nilgai: {
    body: 0x7f8da3,
    dark: 0x5f6e85,
    light: 0x9fb0c4,
    head: 0x8a97ab,
    bx: 5,
    bw: 9,
    by: 4,
    bh: 5,
    hw: 4,
    hh: 4,
    hy: 2,
    ear: 0xf4f1de,
    horn: 0x2b2d42,
    patch: 0xf4f1de,
  },
  deer: {
    body: 0xc98b4e,
    dark: 0xa66a35,
    light: 0xe0a868,
    head: 0xc98b4e,
    bx: 5,
    bw: 8,
    by: 5,
    bh: 4,
    hw: 4,
    hh: 3,
    hy: 3,
    ear: 0xe0a868,
    antler: 0x7a5a3a,
    spots: true,
    belly: 0xf4f1de,
  },
  dog: {
    body: 0xa9743f,
    dark: 0x7a4f28,
    light: 0xc9955a,
    head: 0xb9824a,
    bx: 5,
    bw: 8,
    by: 7,
    bh: 4,
    hw: 4,
    hh: 4,
    hy: 5,
    ear: 0x7a4f28,
    tailUp: true,
    snout: 0x7a4f28,
  },
  cow: {
    body: 0xf4f1de,
    dark: 0xcfc7b0,
    light: 0xffffff,
    head: 0xf4f1de,
    bx: 4,
    bw: 10,
    by: 4,
    bh: 6,
    hw: 4,
    hh: 4,
    hy: 4,
    ear: 0xcfc7b0,
    horn: 0xe8d9a0,
    snout: 0xf0a6a6,
    patches: true,
  },
  // A grey tabby: small, tail up.
  cat: {
    body: 0x8e8e9a,
    dark: 0x5c5c68,
    light: 0xb4b4c0,
    head: 0x9a9aa6,
    bx: 6,
    bw: 7,
    by: 8,
    bh: 4,
    hw: 4,
    hh: 4,
    hy: 6,
    ear: 0x5c5c68,
    tailUp: true,
    snout: 0xf0a6a6,
    spots: true,
  },
  // A black-and-white street dog (the other "Sheru").
  dog2: {
    body: 0x2f2f38,
    dark: 0x1c1c22,
    light: 0x4a4a56,
    head: 0x34343e,
    bx: 5,
    bw: 8,
    by: 7,
    bh: 4,
    hw: 4,
    hh: 4,
    hy: 5,
    ear: 0x1c1c22,
    tailUp: true,
    snout: 0xf4f1de,
    belly: 0xf4f1de,
  },
};

function quadSide(c, x, y, f, a, flip) {
  const R = (i, j, w, h, col) => c.rect(flip ? x + 16 - i - w : x + i, y + j, w, h, col);
  const S = (i, j, col) => R(i, j, 1, 1, col);
  const legTop = a.by + a.bh - 1;
  const lift = [f === 1 ? [0, 3] : f === 2 ? [1, 2] : []][0];
  [a.bx + 1, a.bx + 3, a.bx + a.bw - 5, a.bx + a.bw - 3].forEach((lx, k) => {
    const end = lift.includes(k) ? 13 : 14;
    R(lx, legTop, 2, end - legTop + 1, a.dark);
    R(lx, end, 2, 1, OUTLINE);
  });
  // tail
  if (a.tailUp) {
    R(a.bx + a.bw, a.by - 2, 1, 3, OUTLINE);
    S(a.bx + a.bw, a.by - 1, a.dark);
  } else {
    R(a.bx + a.bw, a.by + 1, 1, 4, OUTLINE);
    S(a.bx + a.bw, a.by + 2, a.dark);
    S(a.bx + a.bw, a.by + 3, a.dark);
  }
  R(a.bx, a.by, a.bw, a.bh, OUTLINE);
  R(a.bx + 1, a.by + 1, a.bw - 2, a.bh - 2, a.body);
  R(a.bx + 1, a.by + 1, a.bw - 2, 1, a.light);
  R(a.bx + 1, a.by + a.bh - 2, a.bw - 2, 1, a.belly ?? a.dark);
  if (a.spots)
    for (const [sx, sy] of [
      [2, 1],
      [4, 2],
      [6, 1],
    ])
      S(a.bx + sx, a.by + sy, 0xfff0d0);
  if (a.patches) {
    R(a.bx + 3, a.by + 1, 3, 2, 0x3b3b44);
    R(a.bx + 7, a.by + 2, 2, 2, 0x3b3b44);
  }
  if (a.patch) R(a.bx + 1, a.by + 2, 1, 2, a.patch);
  // head and neck
  const hx = a.bx - a.hw + 1;
  R(hx, a.hy, a.hw, a.hh, OUTLINE);
  R(hx + 1, a.hy + 1, a.hw - 2, a.hh - 2, a.head);
  if (a.snout) R(hx, a.hy + a.hh - 2, 1, 1, a.snout);
  if (a.snout) R(hx + 1, a.hy + a.hh - 2, 1, 1, a.snout);
  S(hx + 1, a.hy + 1, OUTLINE);
  S(hx + a.hw - 1, a.hy - 1, a.ear);
  S(hx + a.hw - 2, a.hy - 1, a.ear);
  if (a.horn) R(hx + a.hw - 3, a.hy - 2, 1, 2, a.horn);
  if (a.antler) {
    R(hx + a.hw - 3, a.hy - 4, 1, 3, a.antler);
    R(hx + a.hw - 4, a.hy - 4, 1, 1, a.antler);
    R(hx + a.hw - 2, a.hy - 4, 1, 1, a.antler);
  }
}

function quadFront(c, x, y, f, a, back) {
  const bw = a.bw > 9 ? 12 : 10;
  const bx = Math.floor((16 - bw) / 2);
  const legA = f === 1 ? -1 : 0;
  const legB = f === 2 ? -1 : 0;
  c.rect(x + bx + 1, y + 11 + legA, 2, 3 - legA, a.dark);
  c.rect(x + bx + bw - 3, y + 11 + legB, 2, 3 - legB, a.dark);
  c.rect(x + bx + 1, y + 13 + legA, 2, 1, OUTLINE);
  c.rect(x + bx + bw - 3, y + 13 + legB, 2, 1, OUTLINE);
  const by = back ? 4 : 3;
  c.box(x + bx, y + by, bw, 8, a.body, OUTLINE);
  c.rect(x + bx + 1, y + by + 1, bw - 2, 1, a.light);
  if (a.spots)
    for (const [sx, sy] of [
      [2, 3],
      [5, 5],
      [7, 2],
    ])
      c.set(x + bx + sx, y + by + sy, 0xfff0d0);
  if (a.patches) {
    c.rect(x + bx + 2, y + by + 2, 3, 3, 0x3b3b44);
    c.rect(x + bx + bw - 4, y + by + 4, 3, 3, 0x3b3b44);
  }
  if (back) {
    c.rect(x + 7, y + 11, 2, 3, OUTLINE);
    c.set(x + 7, y + 11, a.dark);
    c.set(x + 8, y + 12, a.dark);
    const hw = a.hw + 1;
    c.box(x + Math.floor((16 - hw) / 2), y + 1, hw, 4, a.head, OUTLINE);
    c.set(x + 5, y + 1, a.ear);
    c.set(x + 10, y + 1, a.ear);
    if (a.horn) {
      c.set(x + 4, y, a.horn);
      c.set(x + 11, y, a.horn);
    }
    if (a.antler) {
      c.rect(x + 5, y - 0, 1, 1, a.antler);
      c.rect(x + 10, y - 0, 1, 1, a.antler);
    }
  } else {
    const hw = a.hw + 2;
    const hx = Math.floor((16 - hw) / 2);
    c.box(x + hx, y + 8, hw, 6, a.head, OUTLINE);
    c.rect(x + hx + 1, y + 9, hw - 2, 1, a.light);
    c.set(x + hx + 1, y + 10, OUTLINE);
    c.set(x + hx + hw - 2, y + 10, OUTLINE);
    c.rect(x + hx + 1, y + 12, hw - 2, 1, a.snout ?? a.dark);
    c.set(x + hx - 1, y + 9, a.ear);
    c.set(x + hx + hw, y + 9, a.ear);
    if (a.horn) {
      c.set(x + hx, y + 7, a.horn);
      c.set(x + hx + hw - 1, y + 7, a.horn);
    }
    if (a.antler) {
      c.rect(x + hx, y + 6, 1, 2, a.antler);
      c.rect(x + hx + hw - 1, y + 6, 1, 2, a.antler);
      c.set(x + hx - 1, y + 6, a.antler);
      c.set(x + hx + hw, y + 6, a.antler);
    }
  }
}

function peacock(c, x, y, f, dir) {
  const step = f === 1 ? -1 : f === 2 ? 1 : 0;
  const blue = 0x1f6fd1;
  const lightBlue = 0x4f9be8;
  const green = 0x1f9e55;
  if (dir === "down" || dir === "up") {
    const front = dir === "down";
    spans(
      c,
      x,
      y,
      [
        [0, 5, 10],
        [1, 3, 12],
        [2, 2, 13],
        [3, 1, 14],
        [4, 1, 14],
        [5, 2, 13],
        [6, 3, 12],
      ],
      green,
    );
    if (!front)
      spans(
        c,
        x,
        y,
        [
          [7, 3, 12],
          [8, 4, 11],
          [9, 5, 10],
          [10, 6, 9],
        ],
        green,
      );
    for (const [ex, ey] of [
      [3, 2],
      [7, 1],
      [11, 1],
      [12, 3],
      [2, 4],
      [5, 4],
      [9, 4],
      [8, 7],
    ])
      c.set(x + ex, y + ey, ey < 8 || !front ? 0x2f7fd9 : green);
    for (const [ex, ey] of [
      [3, 2],
      [7, 1],
      [11, 1],
      [12, 3],
      [2, 4],
    ])
      c.set(x + ex, y + ey + 1, 0xffd23f);
    c.rect(x + 7, y + 13, 1, 2 - (step > 0 ? 1 : 0), OUTLINE);
    c.rect(x + 9, y + 13, 1, 2 - (step < 0 ? 1 : 0), OUTLINE);
    if (front) {
      c.box(x + 6, y + 6, 4, 7, blue, OUTLINE);
      c.rect(x + 7, y + 7, 2, 4, lightBlue);
      c.box(x + 7, y + 3, 2, 4, blue, OUTLINE);
      c.set(x + 7, y + 1, 0x2ecc71);
      c.set(x + 8, y + 1, 0x2ecc71);
      c.set(x + 7, y + 2, W2);
      c.set(x + 8, y + 5, 0xffd23f);
    } else {
      c.box(x + 5, y + 6, 6, 7, green, OUTLINE);
      c.rect(x + 6, y + 7, 4, 3, 0x2f7fd9);
      c.set(x + 8, y + 4, blue);
      c.box(x + 7, y + 3, 2, 3, blue, OUTLINE);
    }
    return;
  }
  const flip = dir === "right";
  const R = (i, j, w, h, col) => c.rect(flip ? x + 16 - i - w : x + i, y + j, w, h, col);
  const S = (i, j, col) => R(i, j, 1, 1, col);
  // trailing tail with eye spots
  R(10, 6, 6, 3, green);
  R(11, 7, 5, 1, 0x2ecc71);
  R(12, 9, 4, 1, green);
  S(13, 7, 0x2f7fd9);
  S(15, 8, 0x2f7fd9);
  S(14, 6, 0xffd23f);
  R(10, 5, 2, 1, OUTLINE);
  R(9, 8, 1, 2, OUTLINE);
  R(5, 6, 6, 5, OUTLINE);
  R(6, 7, 4, 3, blue);
  R(6, 7, 4, 1, lightBlue);
  R(7, 9, 3, 1, green);
  // neck and head
  R(3, 3, 3, 6, OUTLINE);
  R(4, 4, 1, 4, blue);
  R(2, 2, 3, 3, OUTLINE);
  S(3, 3, blue);
  S(2, 3, 0xffd23f);
  S(3, 1, 0x2ecc71);
  S(4, 1, 0x2ecc71);
  S(3, 2, 0xf4f1de);
  R(6 + step, 11, 1, 3, OUTLINE);
  R(8 - step, 11, 1, 3, OUTLINE);
}
const W2 = 0xf4f1de;

function duck(c, x, y, f, dir) {
  const step = f === 1 ? -1 : f === 2 ? 1 : 0;
  const orange = 0xf5a623;
  if (dir === "down" || dir === "up") {
    const front = dir === "down";
    c.rect(x + 5 + (step > 0 ? 0 : 0), y + 13, 2, step > 0 ? 1 : 2, orange);
    c.rect(x + 9, y + 13, 2, step < 0 ? 1 : 2, orange);
    c.box(x + 4, y + 6, 8, 8, 0xffffff, OUTLINE);
    c.rect(x + 5, y + 7, 6, 1, 0xdfe6ee);
    c.rect(x + 5, y + 11, 6, 2, 0xe4e9f0);
    if (front) {
      c.box(x + 5, y + 2, 6, 6, 0xffffff, OUTLINE);
      c.rect(x + 7, y + 6, 2, 2, orange);
      c.set(x + 6, y + 4, OUTLINE);
      c.set(x + 9, y + 4, OUTLINE);
    } else {
      c.box(x + 5, y + 2, 6, 5, 0xffffff, OUTLINE);
      c.rect(x + 6, y + 8, 4, 3, 0xdfe6ee);
      c.set(x + 7, y + 14, 0xffffff);
    }
    return;
  }
  const flip = dir === "right";
  const R = (i, j, w, h, col) => c.rect(flip ? x + 16 - i - w : x + i, y + j, w, h, col);
  const S = (i, j, col) => R(i, j, 1, 1, col);
  R(6 + step, 12, 2, 2, orange);
  R(9 - step, 12, 2, 2, orange);
  R(11, 7, 2, 2, OUTLINE);
  S(12, 7, 0xffffff);
  R(4, 7, 8, 6, OUTLINE);
  R(5, 8, 6, 4, 0xffffff);
  R(6, 9, 4, 1, 0xdfe6ee);
  R(3, 3, 5, 5, OUTLINE);
  R(4, 4, 3, 3, 0xffffff);
  R(0, 5, 3, 2, OUTLINE);
  R(0, 5, 2, 1, orange);
  S(4, 4, OUTLINE);
}

/** A blue-grey rock pigeon with a green-purple neck, bobbing as it walks. */
function pigeon(c, x, y, f, dir) {
  const bob = f === 1 ? 1 : 0;
  const pink = 0xe58a9a;
  const grey = 0x8d97ad;
  const light = 0xb3bccd;
  const neck = 0x4f9a7e;
  if (dir === "down" || dir === "up") {
    c.rect(x + 6, y + 13, 1, 2, pink);
    c.rect(x + 9, y + 13, 1, 2, pink);
    c.box(x + 5, y + 8, 6, 6, grey, OUTLINE);
    c.rect(x + 6, y + 9, 4, 1, light);
    c.rect(x + 6, y + 11, 4, 1, 0x3b3b50);
    c.box(x + 6, y + 4 + bob, 4, 5, grey, OUTLINE);
    c.rect(x + 7, y + 7 + bob, 2, 1, neck);
    if (dir === "down") {
      c.set(x + 7, y + 5 + bob, 0xffa040);
      c.set(x + 8, y + 5 + bob, 0xffa040);
      c.set(x + 7, y + 6 + bob, OUTLINE);
    }
    return;
  }
  const flip = dir === "right";
  const R = (i, j, w, h, col) => c.rect(flip ? x + 16 - i - w : x + i, y + j, w, h, col);
  R(7, 13, 1, 2, pink);
  R(9, 13, 1, 2, pink);
  R(5, 8, 8, 6, OUTLINE);
  R(6, 9, 6, 4, grey);
  R(8, 10, 4, 1, 0x3b3b50);
  R(12, 9, 2, 2, OUTLINE);
  R(4 - bob, 4 + bob, 4, 5, OUTLINE);
  R(5 - bob, 5 + bob, 2, 3, grey);
  R(5 - bob, 7 + bob, 2, 1, neck);
  R(3 - bob, 6 + bob, 1, 1, 0xffa040);
  R(5 - bob, 5 + bob, 1, 1, OUTLINE);
}

function monkey(c, x, y, f, dir) {
  const step = f === 1 ? -1 : f === 2 ? 1 : 0;
  const fur = 0x9a6b3c;
  const face = 0xe3b58f;
  if (dir === "down" || dir === "up") {
    const front = dir === "down";
    c.rect(x + 5, y + 13, 2, step > 0 ? 1 : 2, OUTLINE);
    c.rect(x + 9, y + 13, 2, step < 0 ? 1 : 2, OUTLINE);
    c.rect(x + 3, y + 8 + (step > 0 ? 1 : 0), 2, 4, OUTLINE);
    c.rect(x + 11, y + 8 + (step < 0 ? 1 : 0), 2, 4, OUTLINE);
    c.set(x + 3, y + 9, fur);
    c.set(x + 12, y + 9, fur);
    c.box(x + 5, y + 8, 6, 6, fur, OUTLINE);
    if (front) c.rect(x + 6, y + 9, 4, 3, 0xc99a6a);
    c.box(x + 4, y + 2, 8, 7, 0x8a5c30, OUTLINE);
    c.set(x + 3, y + 5, face);
    c.set(x + 12, y + 5, face);
    if (front) {
      c.rect(x + 5, y + 4, 6, 4, face);
      c.set(x + 6, y + 5, OUTLINE);
      c.set(x + 9, y + 5, OUTLINE);
      c.rect(x + 7, y + 7, 2, 1, 0xb5805a);
    } else {
      c.rect(x + 7, y + 13, 1, 2, fur);
      c.set(x + 8, y + 14, fur);
    }
    return;
  }
  const flip = dir === "right";
  const R = (i, j, w, h, col) => c.rect(flip ? x + 16 - i - w : x + i, y + j, w, h, col);
  const S = (i, j, col) => R(i, j, 1, 1, col);
  R(12, 8, 1, 5, OUTLINE);
  R(13, 6, 1, 3, OUTLINE);
  S(12, 9, fur);
  S(13, 7, fur);
  R(5 + step, 13, 2, 1, OUTLINE);
  R(8 - step, 13, 2, 1, OUTLINE);
  R(5 + step, 11, 2, 2, fur);
  R(8 - step, 11, 2, 2, fur);
  R(4, 7, 7, 5, OUTLINE);
  R(5, 8, 5, 3, fur);
  R(5, 10, 2, 1, 0xc99a6a);
  R(3, 8 + (step > 0 ? 1 : 0), 2, 3, OUTLINE);
  S(3, 9, fur);
  R(2, 2, 7, 6, OUTLINE);
  R(3, 3, 5, 4, 0x8a5c30);
  R(2, 4, 3, 3, face);
  S(3, 4, OUTLINE);
  S(6, 2, face);
}

function animal(c, ox, kind) {
  ["down", "left", "right", "up"].forEach((dir, row) => {
    for (let f = 0; f < 3; f++) {
      const x = ox + f * TILE;
      const y = row * TILE;
      if (kind === "peacock") peacock(c, x, y, f, dir);
      else if (kind === "duck") duck(c, x, y, f, dir);
      else if (kind === "monkey") monkey(c, x, y, f, dir);
      else if (kind === "pigeon") pigeon(c, x, y, f, dir);
      else if (dir === "left" || dir === "right") quadSide(c, x, y, f, ANIMALS[kind], dir === "right");
      else quadFront(c, x, y, f, ANIMALS[kind], dir === "up");
    }
  });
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
  // 6 and 7 are left blank for other work
  null,
  null,
  // 8 hawker: white ganji, red-white gamchha on the shoulder, green lungi
  {
    top: 0xf4f1de,
    trim: 0xd6d0bc,
    legs: 0x2f8f9e,
    skin: 0xb97d5a,
    hair: 0x2b2d42,
    style: "short",
    skirt: 0x2f8f9e,
    shoulder: 0xd6361e,
  },
  // 9 tourist: sun hat, backpack, pale skin
  {
    top: 0x2f9fd0,
    trim: 0xf4f1de,
    legs: 0xc9b38f,
    skin: 0xf5d5c0,
    hair: 0xd9a441,
    style: "short",
    hat: 0xf2d98c,
    hatBand: 0xd6361e,
    pack: 0xd6361e,
  },
  // 10 jogger: blue tracksuit, red headband
  { top: 0x2b6cb0, trim: 0xffffff, legs: 0x1f3b60, skin: 0xc98d68, hair: 0x2b2d42, style: "short", band: 0xd6361e },
  // 11 priest: saffron robe, tilak
  {
    top: 0xf08a24,
    trim: 0xffd23f,
    legs: 0xf08a24,
    skin: 0xc98d68,
    hair: 0x2b2d42,
    style: "short",
    long: true,
    tilak: 0xd6361e,
  },
  // 12-18 animals
  { animal: "peacock" },
  { animal: "monkey" },
  { animal: "nilgai" },
  { animal: "deer" },
  { animal: "duck" },
  { animal: "dog" },
  { animal: "cow" },
  // 19 kid: small, bright tee
  { top: 0xff4fa0, trim: 0xffd23f, legs: 0x3a5a8c, skin: 0xd9a07a, hair: 0x2b2d42, style: "short", kid: true },
  { animal: "cat" },
  { animal: "pigeon" },
  { animal: "dog2" },
  // 23 dog walker: track pants, sports tee (the morning-walk uncle with his Labrador)
  { top: 0x2e9e6a, trim: 0xf4f1de, legs: 0x2b2d42, skin: 0xc98d68, hair: 0xa8a8b0, style: "short" },
  // 24 rickshaw wallah: white baniyan, checked gamchha on the head, khaki legs
  {
    top: 0xf4f1de,
    trim: 0xd9d4c2,
    legs: 0xb8a070,
    skin: 0xb9805a,
    hair: 0x2b2d42,
    style: "short",
    headCloth: 0xd62828,
  },
  // 25 porter: red shirt, a sack carried on the head
  { top: 0xc8352b, trim: 0xe8665c, legs: 0x4a3f35, skin: 0xb9805a, hair: 0x2b2d42, style: "short", headSack: 0xb98a55 },
  // 26 UPSC aspirant: plain kurta, specs, notes held in front
  {
    top: 0xd8cfae,
    trim: 0xf4f1de,
    legs: 0x3a4a6b,
    skin: 0xd9a07a,
    hair: 0x2b2d42,
    style: "short",
    specs: true,
    notes: true,
  },
  // 27 coaching tout: bright orange shirt, a stack of flyers
  { top: 0xff7a1a, trim: 0xffb36b, legs: 0x2b2d42, skin: 0xc98d68, hair: 0x2b2d42, style: "short", flyers: true },
  // 28 gym bro: sleeveless tank, broad, shaker bottle
  {
    top: 0x2b2d42,
    trim: 0x4a4e66,
    legs: 0x3a3d4a,
    skin: 0xc98d68,
    hair: 0x1a1a22,
    style: "short",
    broad: true,
    bottle: true,
  },
  // 29 Punjabi aunty: bright suit, phulkari dupatta, bun
  {
    top: 0x2ea8a0,
    trim: 0xf4f1de,
    legs: 0x2ea8a0,
    skin: 0xd9a07a,
    hair: 0x2b2d42,
    style: "bun",
    dupatta: 0xe0342e,
    long: true,
  },
  // 30 techie: polo, lanyard, black laptop backpack
  {
    top: 0x3a6ea5,
    trim: 0x5b8fc7,
    legs: 0x4a4e57,
    skin: 0xd9a07a,
    hair: 0x2b2d42,
    style: "short",
    lanyard: true,
    pack: 0x1f2026,
  },
  // 31 DU student: short kurta over jeans, cloth jhola on the shoulder
  { top: 0xe0a030, trim: 0xf5d28f, legs: 0x3a5a8c, skin: 0xd9a07a, hair: 0x2b2d42, style: "short", jhola: 0xd8c9a0 },
  // 32 chai break: office shirt, a small kulhad
  { top: 0xc9d8ee, trim: 0xf4f1de, legs: 0x2b2d42, skin: 0xc98d68, hair: 0x2b2d42, style: "short", cup: true },
];

function person(c, ox, p) {
  ["down", "left", "right", "up"].forEach((dir, row) => {
    for (let f = 0; f < 3; f++) {
      const x = ox + f * TILE;
      const y = row * TILE;
      const step = f === 1 ? -1 : f === 2 ? 1 : 0;
      // A kid is drawn with a lower head and a shorter body.
      const hy = p.kid ? y + 4 : y + 1;
      const bodyY = p.kid ? 9 : 6;
      const bodyH = p.kid ? 4 : p.long ? 8 : 7;
      const bx = p.kid ? 5 : p.broad ? 3 : 4;
      const bw = p.kid ? 6 : p.broad ? 10 : 8;
      const legY = p.kid ? 13 : 12;
      const legH = p.kid ? 2 : 3;
      c.rect(x + 5, y + legY, 2, step > 0 ? legH - 1 : legH, OUTLINE);
      c.rect(x + 9, y + legY, 2, step < 0 ? legH - 1 : legH, OUTLINE);
      c.set(x + 5, y + legY, p.legs);
      c.set(x + 9, y + legY, p.legs);
      c.box(x + bx, y + bodyY, bw, bodyH, p.top, OUTLINE);
      c.rect(x + bx + 1, y + bodyY + 1, bw - 2, 1, p.trim);
      if (dir === "left") c.rect(x + bx + 1, y + bodyY + 2, 1, Math.max(1, bodyH - 3), p.trim);
      if (dir === "right") c.rect(x + bx + bw - 2, y + bodyY + 2, 1, Math.max(1, bodyH - 3), p.trim);
      if (p.skirt) c.box(x + bx, y + bodyY + bodyH - 4, bw, 4, p.skirt, OUTLINE);
      if (p.shoulder) c.rect(dir === "right" ? x + bx + bw - 3 : x + bx, y + bodyY, 3, 2, p.shoulder);
      if (p.pack) {
        if (dir === "up") c.box(x + 5, y + bodyY + 1, 6, 6, p.pack, OUTLINE);
        else if (dir === "left") c.box(x + 11, y + bodyY + 1, 3, 6, p.pack, OUTLINE);
        else if (dir === "right") c.box(x + 2, y + bodyY + 1, 3, 6, p.pack, OUTLINE);
        else {
          c.rect(x + 5, y + bodyY + 1, 1, 5, p.pack);
          c.rect(x + 10, y + bodyY + 1, 1, 5, p.pack);
        }
      }
      if (p.style === "long" && dir !== "down") c.rect(x + 4, hy + 4, 8, 4, p.hair);
      c.box(x + 4, hy, 8, 6, p.skin, OUTLINE);
      if (dir === "up") c.rect(x + 5, hy + 1, 6, 4, p.hair);
      else c.rect(x + 5, hy + 1, 6, 2, p.hair);
      if (p.style === "long" && dir === "down") {
        c.rect(x + 4, hy + 1, 1, 6, p.hair);
        c.rect(x + 11, hy + 1, 1, 6, p.hair);
      }
      if (p.style === "bun") c.box(x + 6, hy - 1, 4, 3, p.hair, OUTLINE);
      if (p.style === "cap") {
        c.rect(x + 4, hy, 8, 2, 0x2b3a5a);
        if (dir === "down") c.rect(x + 4, hy + 2, 8, 1, 0x1a2238);
        c.set(x + 7, hy, 0xffd23f);
      }
      if (p.band) c.rect(x + 4, hy + 2, 8, 1, p.band);
      if (p.hat) {
        c.rect(x + 5, hy - 1, 6, 2, p.hat);
        c.rect(x + 5, hy, 6, 1, p.hatBand);
        c.rect(x + 2, hy + 1, 12, 1, OUTLINE);
        c.rect(x + 3, hy + 1, 10, 1, p.hat);
        c.rect(x + 3, hy + 2, 10, 1, OUTLINE);
      }
      if (dir === "down") {
        c.set(x + 6, hy + 4, OUTLINE);
        c.set(x + 9, hy + 4, OUTLINE);
        if (p.tilak) {
          c.set(x + 7, hy + 3, p.tilak);
          c.set(x + 8, hy + 3, p.tilak);
        }
      }
      if (dir === "left") c.set(x + 5, hy + 4, OUTLINE);
      if (dir === "right") c.set(x + 10, hy + 4, OUTLINE);
      if (p.broad) {
        // Bare arms at the sides of the tank top.
        c.rect(x + bx - 1, y + bodyY + 1, 1, 4, OUTLINE);
        c.rect(x + bx + bw, y + bodyY + 1, 1, 4, OUTLINE);
        c.rect(x + bx, y + bodyY + 1, 1, 4, p.skin);
        c.rect(x + bx + bw - 1, y + bodyY + 1, 1, 4, p.skin);
      }
      if (p.dupatta) {
        // A phulkari dupatta: bright cloth over the shoulders with a stitched pattern.
        c.rect(x + bx, y + bodyY, bw, 2, p.dupatta);
        if (dir === "down") c.rect(x + bx + 2, y + bodyY + 2, 1, 4, p.dupatta);
        if (dir === "up") c.rect(x + bx, y + bodyY, bw, 5, p.dupatta);
        for (let i = 0; i < bw; i += 2) c.set(x + bx + i, y + bodyY + (i % 4 ? 0 : 1), 0xffd23f);
        if (dir === "up") for (let i = 1; i < bw; i += 2) c.set(x + bx + i, y + bodyY + 3, 0x2f9e44);
      }
      if (p.lanyard) {
        if (dir === "down") {
          c.set(x + 7, y + bodyY, 0xd62828);
          c.set(x + 8, y + bodyY, 0xd62828);
          c.set(x + 7, y + bodyY + 1, 0xd62828);
          c.set(x + 8, y + bodyY + 1, 0xd62828);
          c.rect(x + 7, y + bodyY + 2, 2, 2, 0xf4f1de);
          c.set(x + 7, y + bodyY + 2, 0x57d8f0);
        } else if (dir !== "up") c.rect(dir === "left" ? x + 5 : x + 10, y + bodyY, 1, 3, 0xd62828);
      }
      if (p.jhola) {
        // A cloth bag on a strap across the body, the bag at the hip.
        if (dir === "down") {
          for (let i = 0; i < 4; i++) c.set(x + bx + 1 + i, y + bodyY + 1 + i, p.jhola);
          c.box(x + 9, y + bodyY + 4, 4, 4, p.jhola, OUTLINE);
          c.rect(x + 10, y + bodyY + 5, 2, 1, 0xc0392b);
        } else if (dir === "up") {
          for (let i = 0; i < 4; i++) c.set(x + bx + bw - 2 - i, y + bodyY + 1 + i, p.jhola);
          c.box(x + 3, y + bodyY + 4, 4, 4, p.jhola, OUTLINE);
        } else {
          const jx = dir === "left" ? x + 10 : x + 2;
          c.box(jx, y + bodyY + 3, 4, 5, p.jhola, OUTLINE);
          c.rect(jx + 1, y + bodyY + 4, 2, 1, 0xc0392b);
          c.set(dir === "left" ? x + 8 : x + 7, y + bodyY + 1, p.jhola);
        }
      }
      if (p.notes && dir !== "up") {
        // Notes held in front: white sheets with a few ruled lines.
        const nx = dir === "down" ? x + 5 : dir === "left" ? x + 2 : x + 11;
        const nw = dir === "down" ? 6 : 3;
        c.box(nx, y + bodyY + 2, nw, 5, 0xffffff, OUTLINE);
        c.rect(nx + 1, y + bodyY + 3, nw - 2, 1, 0x8d99ae);
        c.rect(nx + 1, y + bodyY + 5, nw - 2, 1, 0x8d99ae);
      }
      if (p.flyers && dir !== "up") {
        // A fan of colourful flyers in the hand.
        const fx = dir === "right" ? x + 12 : dir === "left" ? x + 1 : x + 11;
        for (const [k, col] of [0xffd23f, 0xe84a8a, 0x57d8f0, 0x2ecc71].entries())
          c.box(fx - (dir === "down" ? k % 2 : 0), y + bodyY + 2 + k, 4, 3, col, OUTLINE);
      }
      if (p.flyers && dir === "up") c.box(x + 12, y + bodyY + 2, 3, 4, 0xffd23f, OUTLINE);
      if (p.bottle) {
        const bxp = dir === "left" ? x + 1 : dir === "right" ? x + 13 : dir === "down" ? x + 12 : x + 2;
        c.box(bxp, y + bodyY + 2, 3, 5, 0x57d8f0, OUTLINE);
        c.rect(bxp, y + bodyY + 1, 3, 1, 0x2b2d42);
        c.set(bxp + 1, y + bodyY + 3, 0xffffff);
      }
      if (p.cup) {
        const cxp = dir === "left" ? x + 3 : dir === "right" ? x + 10 : dir === "down" ? x + 10 : x + 3;
        c.box(cxp, y + bodyY + 3, 3, 3, 0xc8553d, OUTLINE);
        c.set(cxp + 1, y + bodyY + 3, 0xf1dca7);
        c.set(cxp + 1, y + bodyY + 1, 0xe0e0e0);
      }
      if (p.specs) {
        if (dir === "down") {
          c.rect(x + 5, hy + 3, 3, 1, OUTLINE);
          c.rect(x + 8, hy + 3, 3, 1, OUTLINE);
          c.set(x + 5, hy + 4, 0x9ad0e8);
          c.set(x + 7, hy + 4, 0x9ad0e8);
          c.set(x + 8, hy + 4, 0x9ad0e8);
          c.set(x + 10, hy + 4, 0x9ad0e8);
        } else if (dir !== "up") {
          c.rect(dir === "left" ? x + 4 : x + 9, hy + 3, 3, 1, OUTLINE);
          c.set(dir === "left" ? x + 4 : x + 11, hy + 4, 0x9ad0e8);
        }
      }
      if (p.headCloth) {
        // A checked gamchha tied around the head, knot at the side.
        c.rect(x + 4, hy - 1, 8, 4, p.headCloth);
        for (let i = 0; i < 8; i++)
          for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) c.set(x + 4 + i, hy - 1 + j, 0xf4f1de);
        c.rect(x + 4, hy - 1, 8, 1, OUTLINE);
        c.rect(x + 4, hy + 3, 8, 1, 0xa31f1f);
        if (dir === "left") c.rect(x + 12, hy + 2, 2, 3, p.headCloth);
        else if (dir === "right") c.rect(x + 2, hy + 2, 2, 3, p.headCloth);
        else if (dir === "up") c.rect(x + 7, hy + 3, 2, 3, p.headCloth);
      }
      if (p.headSack) {
        // A gunny sack balanced on the head.
        c.box(x + 3, y, 10, 4, p.headSack, OUTLINE);
        c.rect(x + 4, y + 1, 8, 1, 0xd9b27a);
        c.rect(x + 5, y + 3, 6, 1, 0x8a6538);
        c.set(x + 6, y + 2, 0x8a6538);
        c.set(x + 10, y + 2, 0x8a6538);
      }
    }
  });
}

function npcs() {
  const c = new Canvas(TILE * 3 * PEOPLE.length, TILE * 4);
  PEOPLE.forEach((p, i) => {
    if (!p) return;
    if (p.animal) animal(c, i * TILE * 3, p.animal);
    else person(c, i * TILE * 3, p);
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
