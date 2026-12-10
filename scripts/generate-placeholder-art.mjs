// Generates placeholder tiles, the avatar sheet and the NPC sheets as PNGs (no dependencies).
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
  // 48 office tower roof: dark membrane with AC units
  {
    const [x, y] = at(48);
    c.rect(x, y, TILE, TILE, 0x6b7385);
    speckle(c, x, y, 0x5e6576, 0.1, 48);
    c.box(x + 3, y + 3, 6, 5, 0xc9ccd1, OUTLINE);
    c.rect(x + 4, y + 4, 4, 1, 0xe8eaee);
    c.rect(x + 5, y + 5, 2, 2, 0x4a4e57);
    c.rect(x, y, TILE, 1, 0x8790a3);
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

// Tileset: 4 columns; ids 0-11 are indoor, 12 onward outdoor. Tile ids (0-based) are listed in docs/art-pipeline.md.
const TILE_COUNT = 52;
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
console.log("Wrote tileset.png, avatar.png and npcs.png to", OUT);
