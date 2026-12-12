// Placeholder 16x16 signboard emblems for brands, parody companies and Outlet kinds.
// Original simplified pixel art that only evokes each brand; real art replaces it.
// Used by scripts/generate-placeholder-art.mjs, which passes in its Canvas class.

export const EMBLEM = 16;
export const EMBLEM_COLUMNS = 8;

const OUTLINE = 0x3b2a20;
const INK = 0x1a1a1a;
const WHITE = 0xffffff;
const CREAM = 0xf3e6c8;
const GOLD = 0xd4a838;
const SLATE = 0x2b2d42;
const LIGHT = 0xedf2f4;

// Rounded plate filling the whole frame, with a 1px outline.
function plate(c, x, y, fill, line = OUTLINE) {
  c.rect(x + 1, y, 14, 16, line);
  c.rect(x, y + 1, 16, 14, line);
  c.rect(x + 1, y + 1, 14, 14, fill);
  for (const [i, j] of [
    [1, 1],
    [14, 1],
    [1, 14],
    [14, 14],
  ])
    c.set(x + i, y + j, line);
}

// Round badge filling the frame, with a 1px outline.
function disc(c, x, y, fill, line = OUTLINE, r = 7.6) {
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const d = Math.hypot(i - 7.5, j - 7.5);
      if (d <= r) c.set(x + i, y + j, d > r - 1.1 ? line : fill);
    }
}

// Ring of colour `hex` between radii `inner` and `outer`, centred on the frame.
function ring(c, x, y, hex, inner, outer) {
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const d = Math.hypot(i - 7.5, j - 7.5);
      if (d >= inner && d <= outer) c.set(x + i, y + j, hex);
    }
}

// Paints string art: each char looks up a colour in `pal`; "." and unknown chars stay untouched.
function art(c, x, y, rows, pal) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const hex = pal[row[i]];
      if (hex !== undefined) c.set(x + i, y + j, hex);
    }
  });
}

// Neutral plate with a light icon, for Outlet kinds without a brand.
function kind(c, x, y, rows, pal = {}) {
  plate(c, x, y, SLATE, 0x14151f);
  art(c, x, y, rows, { w: LIGHT, o: 0x8d99ae, ...pal });
}

const PAINTERS = {
  mcdonalds(c, x, y) {
    plate(c, x, y, 0xda291c);
    art(
      c,
      x + 2,
      y + 3,
      [
        "..yy....yy..",
        ".yyyy..yyyy.",
        "yy..yyyy..yy",
        "yy...yy...yy",
        "yy...yy...yy",
        "yy...yy...yy",
        "yy...yy...yy",
        "yy...yy...yy",
        "yy...yy...yy",
      ],
      { y: 0xffc72c },
    );
  },
  dominos(c, x, y) {
    for (let j = 0; j < 16; j++)
      for (let i = 0; i < 16; i++) {
        const d = Math.abs(i - 7.5) + Math.abs(j - 7.5);
        if (d > 8) continue;
        let hex = i > j ? 0xe31837 : 0x006491;
        if (i === j) hex = WHITE;
        if (d > 7) hex = OUTLINE;
        c.set(x + i, y + j, hex);
      }
    c.rect(x + 9, y + 5, 2, 2, WHITE);
    c.rect(x + 4, y + 9, 2, 2, WHITE);
    c.rect(x + 7, y + 11, 2, 2, WHITE);
  },
  kfc(c, x, y) {
    for (let j = 0; j < 15; j++) {
      const inset = Math.floor(j / 5);
      const w = 14 - inset * 2;
      for (let i = 0; i < w; i++) {
        const stripe = Math.floor(i / 2) % 2 ? WHITE : 0xc8102e;
        c.set(x + 1 + inset + i, y + 1 + j, j < 4 ? 0xc8102e : stripe);
      }
      c.set(x + inset, y + 1 + j, OUTLINE);
      c.set(x + 15 - inset, y + 1 + j, OUTLINE);
    }
    c.rect(x + 1, y, 14, 1, OUTLINE);
    c.rect(x + 3, y + 15, 10, 1, OUTLINE);
    c.rect(x + 2, y + 4, 12, 1, WHITE);
    art(c, x + 5, y + 1, ["w.w.w.", "wwwww."], { w: WHITE });
  },
  starbucks(c, x, y) {
    disc(c, x, y, 0x00704a, 0x1e3932);
    ring(c, x, y, WHITE, 5, 5.9);
    art(c, x + 5, y + 5, ["w.ww.w", "wwwwww", "......", ".wwww.", ".w..w.", "..ww.."], { w: WHITE });
  },
  burgerking(c, x, y) {
    art(
      c,
      x,
      y + 1,
      [
        "....oooooooo....",
        "..oottttttttoo..",
        ".ottttttttttttto",
        "otttttttttttttto",
        "otttttttttttttto",
        "rrrrrrrrrrrrrrrr",
        "rrrrrrrrrrrrrrrr",
        "rrrrrrrrrrrrrrrr",
        "rrrrrrrrrrrrrrrr",
        "otttttttttttttto",
        ".ottttttttttttto",
        "..oottttttttoo..",
        "....oooooooo....",
      ],
      { o: OUTLINE, t: 0xf5b041, r: 0xd62300 },
    );
    art(c, x + 1, y + 6, ["oooooooooooooo"], { o: OUTLINE });
    c.set(x, y + 6, OUTLINE);
    c.set(x + 15, y + 6, OUTLINE);
    c.set(x, y + 9, OUTLINE);
    c.set(x + 15, y + 9, OUTLINE);
    c.rect(x + 1, y + 7, 14, 1, 0x1f4ea8);
    c.rect(x + 1, y + 6, 14, 1, 0xd62300);
  },
  pizzahut(c, x, y) {
    plate(c, x, y, INK);
    art(
      c,
      x + 1,
      y + 2,
      ["....rrrrrr....", "...rrrrrrrr...", "..rrrrrrrrrr..", ".rrrrrrrrrrrr.", "rrrrrrrrrrrrrr", "rr..........rr"],
      { r: 0xee3124 },
    );
    c.rect(x + 3, y + 10, 10, 2, WHITE);
    c.rect(x + 4, y + 12, 8, 1, 0xee3124);
  },
  subway(c, x, y) {
    plate(c, x, y, 0x008c15);
    art(
      c,
      x + 1,
      y + 3,
      [
        "..y...........",
        ".yy...........",
        "yyyyyyyyyy....",
        ".yy...........",
        "..y...........",
        "..........y...",
        "..........yy..",
        "....yyyyyyyyyy",
        "..........yy..",
        "..........y...",
      ],
      { y: 0xffc600 },
    );
  },
  tacobell(c, x, y) {
    plate(c, x, y, 0x702082);
    art(
      c,
      x + 3,
      y + 2,
      [
        "....pp....",
        "...pwwp...",
        "..pwwwwp..",
        "..pwwwwp..",
        "..pwwwwp..",
        ".pwwwwwwp.",
        "pwwwwwwwwp",
        "pppppppppp",
        "....ww....",
      ],
      { p: 0xff2d8a, w: WHITE },
    );
  },
  cafecoffeeday(c, x, y) {
    art(
      c,
      x,
      y,
      [
        "..oooooooooooo..",
        ".orrrrrrrrrrrro.",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        "orrrrrrrrrrrrrro",
        ".orrrrrrrrrrrro.",
        "..oorrooooooooo.",
        "...orro.........",
        "...oro..........",
        "...oo...........",
      ],
      { o: OUTLINE, r: 0xd2232a },
    );
    art(c, x + 4, y + 2, [".w.w...", "..w.w..", "wwwwww.", "wwwww.w", "wwwww.w", "wwwwww.", ".www..."], { w: WHITE });
  },
  haldirams(c, x, y) {
    disc(c, x, y, 0xc4161c);
    ring(c, x, y, 0xffd200, 4.6, 6);
    art(c, x + 6, y + 5, ["y..y", "y..y", "yyyy", "y..y", "y..y", "y..y"], {
      y: 0xffd200,
    });
  },
  bikanervala(c, x, y) {
    plate(c, x, y, 0xf7941d);
    art(
      c,
      x + 3,
      y + 3,
      [
        "..mmmmm...",
        ".m.....m..",
        "m..mmm..m.",
        "m.m...m.m.",
        "m.m.m.m.m.",
        "m.m..m..m.",
        "m..m...m..",
        ".m..mmm...",
        "..m.......",
        "...mmmmm..",
      ],
      { m: 0x7a1530 },
    );
  },
  wowmomo(c, x, y) {
    plate(c, x, y, 0xffd200);
    art(
      c,
      x + 2,
      y + 3,
      [
        ".....rr.....",
        "....rwwr....",
        "...rwrwwr...",
        "..rwwrwrwr..",
        ".rwwwwwwwwr.",
        "rwwwwwwwwwwr",
        "rwwwwwwwwwwr",
        ".rwwwwwwwwr.",
        "..rrrrrrrr..",
      ],
      { r: 0xd7182a, w: WHITE },
    );
  },
  thirdwave(c, x, y) {
    plate(c, x, y, INK);
    for (let k = 0; k < 3; k++) art(c, x + 2, y + 3 + k * 4, [".cc...cc...c", "c..c.c..c.c."], { c: CREAM });
  },
  bluetokai(c, x, y) {
    plate(c, x, y, 0x1f4f9c);
    art(
      c,
      x + 2,
      y + 3,
      [
        "........ww..",
        ".......wwwy.",
        "w.....wwww..",
        "ww...wwww...",
        "wwwwwwwww...",
        ".wwwwwwww...",
        "..wwwwww....",
        "....ww......",
        "....w.w.....",
      ],
      { w: WHITE, y: 0xffc600 },
    );
  },
  chilis(c, x, y) {
    art(
      c,
      x,
      y,
      [
        "...........gg...",
        "..........g.....",
        "........oggo....",
        ".......orrrro...",
        "......orrrrrro..",
        ".....orrrrrrro..",
        "....orrrrrrrro..",
        "...orrrrrrrro...",
        "..orrrrrrrro....",
        ".orrrrrrrro.....",
        ".orrrrrrro......",
        "orrrrrro........",
        "orrrrro.........",
        "orrro...........",
        ".oo.............",
      ],
      { o: OUTLINE, r: 0xe4002b, g: 0x3a9d23 },
    );
    art(c, x + 7, y + 4, ["..w", ".w.", "w.."], { w: 0xff8a8a });
  },
  barista(c, x, y) {
    plate(c, x, y, 0x5a3a22);
    art(
      c,
      x + 3,
      y + 3,
      [
        "..c.c....",
        ".c.c.....",
        "ccccccc..",
        "ccccccccc",
        "ccccccc.c",
        "ccccccc.c",
        "cccccccc.",
        ".ccccc...",
        "ccccccccc",
      ],
      { c: CREAM },
    );
  },
  theobroma(c, x, y) {
    plate(c, x, y, 0x3d1f10);
    art(
      c,
      x + 2,
      y + 3,
      [
        "..........r.",
        "........cccc",
        "......cccccc",
        "....pppppppp",
        "..cccccccccc",
        "pppppppppppp",
        "bbbbbbbbbbbb",
        "bbbbbbbbbbbb",
      ],
      { c: CREAM, p: 0xe58fa5, b: 0x8a5a3b, r: 0xd2232a },
    );
  },
  social(c, x, y) {
    plate(c, x, y, INK);
    c.box(x + 3, y + 4, 10, 8, 0xffd400, 0xffd400);
    c.rect(x + 4, y + 7, 8, 2, INK);
  },
  pvr(c, x, y) {
    plate(c, x, y, 0xffcc00);
    disc(c, x, y, INK, INK, 6);
    for (const [i, j] of [
      [7, 3],
      [3, 7],
      [11, 7],
      [7, 11],
    ])
      c.rect(x + i, y + j, 2, 2, 0xffcc00);
    c.rect(x + 7, y + 7, 2, 2, 0xffcc00);
  },
  inox(c, x, y) {
    plate(c, x, y, 0x1b2a5c);
    c.rect(x + 1, y + 4, 14, 8, WHITE);
    for (let i = 2; i < 14; i += 3) {
      c.set(x + i, y + 5, 0x1b2a5c);
      c.set(x + i, y + 10, 0x1b2a5c);
    }
    c.rect(x + 2, y + 7, 12, 2, 0xd6001c);
  },
  taj(c, x, y) {
    plate(c, x, y, INK);
    art(
      c,
      x + 2,
      y + 2,
      [
        ".....gg.....",
        "....gggg....",
        "gggggggggggg",
        "g.gggggggg.g",
        "g.gg....gg.g",
        "g.g......g.g",
        "g.g......g.g",
        "g.g......g.g",
        "g.g......g.g",
        "gggg....gggg",
        "gggggggggggg",
      ],
      { g: GOLD },
    );
  },
  itc(c, x, y) {
    plate(c, x, y, 0x7a1a2e);
    art(
      c,
      x + 3,
      y + 2,
      [
        "gggggggggg",
        "g........g",
        "g.gg..gg.g",
        "g..gggg..g",
        "g...gg...g",
        "g..gggg..g",
        "g........g",
        ".g......g.",
        "..g....g..",
        "...g..g...",
        "....gg....",
      ],
      { g: GOLD },
    );
  },
  leela(c, x, y) {
    plate(c, x, y, 0x5c3a21);
    art(
      c,
      x + 2,
      y + 3,
      [
        ".....gg.....",
        "....gggg....",
        "..g.gggg.g..",
        ".ggg.gg.ggg.",
        "gggggggggggg",
        ".gggggggggg.",
        "..gggggggg..",
        "............",
        ".gggggggggg.",
      ],
      { g: GOLD },
    );
  },
  lalit(c, x, y) {
    plate(c, x, y, INK);
    for (let j = 0; j < 12; j++)
      for (let i = 0; i < 12; i++) {
        const d = Math.abs(i - 5.5) + Math.abs(j - 5.5);
        if (d <= 6) c.set(x + 2 + i, y + 2 + j, d > 5 || d < 2 ? GOLD : INK);
      }
  },
  oberoi(c, x, y) {
    plate(c, x, y, INK);
    art(
      c,
      x + 3,
      y + 2,
      [
        "cccccccccc",
        "c........c",
        "c...cc...c",
        "c..c..c..c",
        "c..c..c..c",
        "c...cc...c",
        "c........c",
        ".c......c.",
        "..c....c..",
        "...c..c...",
        "....cc....",
      ],
      { c: CREAM },
    );
  },
  radisson(c, x, y) {
    plate(c, x, y, 0x003d7d);
    ring(c, x, y, WHITE, 3.6, 5.6);
  },
  marriott(c, x, y) {
    plate(c, x, y, INK);
    art(
      c,
      x + 2,
      y + 3,
      [
        ".ww.....ww..",
        "wwww...wwww.",
        "ww.ww.ww.ww.",
        "ww..www..ww.",
        "ww...w...ww.",
        "ww.......ww.",
        "ww.......ww.",
        "............",
        "rrrrrrrrrrrr",
      ],
      { w: WHITE, r: 0xb5121b },
    );
  },
  hyatt(c, x, y) {
    plate(c, x, y, 0x6b3e26);
    c.rect(x + 4, y + 4, 8, 8, WHITE);
    c.rect(x + 6, y + 4, 4, 3, 0x6b3e26);
    c.rect(x + 6, y + 9, 4, 3, 0x6b3e26);
  },
  sagarratna(c, x, y) {
    plate(c, x, y, 0x1e7b34);
    art(
      c,
      x + 2,
      y + 3,
      [
        "............",
        "ooooooooooo.",
        "dddddddddddo",
        "ddDddDddDddo",
        "dddddddddddo",
        "ooooooooooo.",
        "............",
        "..wwwwwwww..",
        ".wwwwwwwwww.",
      ],
      { o: 0x9a5a10, d: 0xf0b030, D: 0xc77a18, w: WHITE },
    );
  },
  monginis(c, x, y) {
    plate(c, x, y, 0xf06ea9);
    art(
      c,
      x + 3,
      y + 2,
      [
        "....r.....",
        "....c.....",
        "wwwwwwwwww",
        "wpwwpwwpww",
        "pppppppppp",
        "bbbbbbbbbb",
        "wwwwwwwwww",
        "bbbbbbbbbb",
        "bbbbbbbbbb",
        ".oooooooo.",
      ],
      { r: 0xffd400, c: CREAM, w: WHITE, p: 0xc2185b, b: 0x8a5a3b, o: OUTLINE },
    );
  },
  bata(c, x, y) {
    plate(c, x, y, 0xe2001a);
    art(
      c,
      x + 2,
      y + 4,
      ["www.........", "wwww........", "wwwww.......", "wwwwwwww....", "wwwwwwwwwww.", "wwwwwwwwwwww", "kkkkkkkkkkkk"],
      { w: WHITE, k: INK },
    );
  },
  nandos(c, x, y) {
    plate(c, x, y, INK);
    art(
      c,
      x + 3,
      y + 2,
      [
        "..r.r.....",
        ".rrrrr....",
        ".rrrrrr...",
        "rrwrrrr...",
        "rrrrrrryy.",
        ".rrrrrrry.",
        "..rrrrr...",
        "..rrrrrrr.",
        ".rrrrrrrrr",
        ".rrrrrrrr.",
        "..rr..rr..",
      ],
      { r: 0xd7182a, w: WHITE, y: 0xffc600 },
    );
  },
  barbequenation(c, x, y) {
    plate(c, x, y, 0x2a1a12);
    art(
      c,
      x + 2,
      y + 2,
      [
        "...r....r...",
        "..rr...rr...",
        "..rrr.rrrr..",
        ".rryrrryrr..",
        ".ryyrrryyrr.",
        "rryyyryyyyr.",
        "ryyyyyyyyyrr",
        "gggggggggggg",
        "............",
        "gggggggggggg",
        "..g......g..",
        "..g......g..",
      ],
      { r: 0xe8501c, y: 0xffc600, g: 0x9aa0a6 },
    );
  },
  karims(c, x, y) {
    plate(c, x, y, 0x0f6b3a);
    art(
      c,
      x + 1,
      y + 2,
      [
        "w.....w.....w.",
        "w....www....w.",
        "w...wwwww...w.",
        "w..wwwwwww..w.",
        "w..wwwwwww..w.",
        "w...wwwww...w.",
        "w.wwwwwwwww.w.",
        "w.w.wwwww.w.w.",
        "w.w.ww.ww.w.w.",
        "w.w.w...w.w.w.",
        "w.w.w...w.w.w.",
        "wwwwwwwwwwwwww",
      ],
      { w: WHITE },
    );
  },
  // Sohna Sadak Dhaba (Murthal, made up for the game): a golden paratha with a dollop of white
  // butter on a saffron highway-sign disc.
  sohnasadak(c, x, y) {
    disc(c, x, y, 0xd9480f);
    art(
      c,
      x + 3,
      y + 4,
      ["...pppp...", ".pppPpppp.", "ppPppppPpp", "pppppPpppp", "ppPpppppPp", ".pppppPpp.", "...pppp..."],
      { p: 0xf2c14e, P: 0xb5702e },
    );
    art(c, x + 6, y + 3, [".ww.", "wwww", ".ww."], { w: WHITE });
    c.rect(x + 4, y + 12, 8, 1, WHITE);
  },
  wengers(c, x, y) {
    plate(c, x, y, CREAM);
    art(
      c,
      x + 2,
      y + 4,
      [
        ".....bbb....",
        "...bbBbbbb..",
        ".bbBbbBbbbb.",
        "bbBbbBbbBbbb",
        "bbbbbbbbbbbb",
        ".bbbbbbbbbb.",
        "b..bbbbbb..b",
        "bb........bb",
      ],
      { b: 0xb5702e, B: 0x7a4418 },
    );
  },

  toggle(c, x, y) {
    plate(c, x, y, WHITE, 0x9aa0a6);
    c.rect(x + 2, y + 5, 12, 6, 0x4285f4);
    c.rect(x + 2, y + 5, 3, 6, 0xea4335);
    c.rect(x + 5, y + 5, 3, 6, 0xfbbc05);
    c.rect(x + 8, y + 5, 3, 6, 0x34a853);
    for (const [i, j] of [
      [2, 5],
      [13, 5],
      [2, 10],
      [13, 10],
    ])
      c.set(x + i, y + j, WHITE);
    c.box(x + 9, y + 4, 6, 8, WHITE, 0x5f6368);
  },
  macrosoft(c, x, y) {
    plate(c, x, y, 0xd9d9d9, 0x737373);
    const sq = (i, j, hex) => {
      c.rect(x + i, y + j, 5, 5, hex);
      c.set(x + i, y + j, 0xd9d9d9);
    };
    sq(3, 3, 0xf25022);
    sq(8, 3, 0x7fba00);
    sq(3, 8, 0x00a4ef);
    sq(8, 8, 0xffb900);
  },
  infosus(c, x, y) {
    plate(c, x, y, 0x007cc3);
    art(
      c,
      x + 2,
      y + 3,
      [
        "..........ww",
        "........www.",
        "......www...",
        "wwwwwww.....",
        ".wwww.......",
        "............",
        "..wwwwwwww..",
        "..w..w..w...",
        "..w..w..w...",
      ],
      { w: WHITE },
    );
  },
  zomatoe(c, x, y) {
    disc(c, x, y, 0xe23744, OUTLINE, 7.4);
    art(c, x + 4, y, [".gg..gg.", "..gggg..", ".gg..gg."], { g: 0x2f9e44 });
    art(c, x + 4, y + 6, ["w..", "w..", ".w."], { w: 0xffb3b8 });
  },
  delight(c, x, y) {
    plate(c, x, y, INK);
    disc(c, x, y, 0x3ddc84, INK, 4.2);
  },

  cafe(c, x, y) {
    kind(c, x, y, [
      "................",
      "................",
      "......o..o......",
      ".....o..o.......",
      "......o..o......",
      "................",
      "...wwwwwwww.....",
      "...wwwwwwwwww...",
      "...wwwwwwww.w...",
      "...wwwwwwww.w...",
      "...wwwwwwwww....",
      "....wwwwww......",
      "..wwwwwwwwwww...",
    ]);
  },
  qsr(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "................",
        ".....bbbbbb.....",
        "...bbbbbbbbbb...",
        "..bbbbbbbbbbbb..",
        "..gggggggggggg..",
        "..mmmmmmmmmmmm..",
        "..yyyyyyyyyyyy..",
        "..bbbbbbbbbbbb..",
        "...bbbbbbbbbb...",
      ],
      { b: 0xf0b14a, g: 0x6cc24a, m: 0x7a3e1d, y: 0xffd23f },
    );
  },
  restaurant(c, x, y) {
    kind(c, x, y, [
      "................",
      "................",
      "..w.w.w.........",
      "..w.w.w...oooo..",
      "..w.w.w..oooooo.",
      "..wwwww.oowwwwoo",
      "...www..owwwwwwo",
      "....w...owwwwwwo",
      "....w...owwwwwwo",
      "....w...oowwwwoo",
      "....w....oooooo.",
      "....w.....oooo..",
      "....w...........",
    ]);
  },
  bar(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "..........g.....",
        "..wwwwwwwwwwww..",
        "...wppppppppw...",
        "....wppppppw....",
        ".....wppppw.....",
        "......wppw......",
        ".......ww.......",
        ".......ww.......",
        ".......ww.......",
        ".......ww.......",
        ".....wwwwww.....",
      ],
      { p: 0xef476f, g: 0x6cc24a },
    );
  },
  hotel(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "................",
        "................",
        "..w.............",
        "..w.............",
        "..wpp...........",
        "..wppwwwwwwwww..",
        "..wwwwwwwwwwww..",
        "..wwwwwwwwwwww..",
        "..w..........w..",
        "..w..........w..",
      ],
      { p: 0x8ecae6 },
    );
  },
  bookstore(c, x, y) {
    kind(c, x, y, [
      "................",
      "................",
      "................",
      "..wwww....wwww..",
      ".wwwwwww.wwwwww.",
      ".wooooww.woooow.",
      ".wwwwwww.wwwwww.",
      ".woooowwowoooow.",
      ".wwwwwwwowwwwww.",
      ".wooooowowooooo.",
      ".wwwwwwwowwwwww.",
      ".....wwwwwww....",
    ]);
  },
  mall(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "......wwww......",
        ".....w....w.....",
        ".....w....w.....",
        "...pppppppppp...",
        "...pppppppppp...",
        "...ppwppppwpp...",
        "...pppppppppp...",
        "...pppppppppp...",
        "...pppppppppp...",
        "...pppppppppp...",
        "...pppppppppp...",
      ],
      { p: 0xef476f },
    );
  },
  cinema(c, x, y) {
    kind(c, x, y, [
      "................",
      "................",
      "..www...........",
      "..ww.ww.........",
      "..w.ww.ww.......",
      "..ww.ww.ww......",
      "..wwwwwwwwwwww..",
      "..wwwwwwwwwwww..",
      "..wooooooooooo..",
      "..wooooooooooo..",
      "..wooooooooooo..",
      "..wwwwwwwwwwww..",
    ]);
  },
  sweets(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "................",
        "......yyyy......",
        ".....yyYyyy.....",
        ".....yyyyYy.....",
        "...yyyyyyyyyy...",
        "..yyYyyyyyyYyy..",
        "..yyyyYyyyyyyy..",
        "..wwwwwwwwwwww..",
        "...wwwwwwwwww...",
      ],
      { y: 0xffb703, Y: 0xfb8500 },
    );
  },
  bakery(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "................",
        "................",
        "....bbbbbbbb....",
        "..bbbbbbbbbbbb..",
        ".bbBbbbBbbbBbbb.",
        ".bbbBbbbBbbbBbb.",
        ".bbbbbbbbbbbbbb.",
        ".bbbbbbbbbbbbbb.",
        "..bbbbbbbbbbbb..",
      ],
      { b: 0xe0a458, B: 0xf4d6a0 },
    );
  },
  store(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "..........tttt..",
        ".........ttttt..",
        "........ttt.tt..",
        ".......ttttttt..",
        "......tttttttt..",
        ".....ttttttttt..",
        "....ttttttttt...",
        "...ttttttttt....",
        "...tttttttt.....",
        "....tttttt......",
        ".....tttt.......",
      ],
      { t: 0xffb703 },
    );
  },
  dhaba(c, x, y) {
    kind(
      c,
      x,
      y,
      [
        "................",
        "................",
        "................",
        ".....o..o.......",
        "......o..o......",
        "................",
        "..wwwwwwwwwwww..",
        ".wyyrrrggrryyyw.",
        ".wyyrrrggrryyyw.",
        "..wwwwwwwwwwww..",
        "...wwwwwwwwww...",
      ],
      { y: 0xffb703, r: 0xd62828, g: 0x6cc24a },
    );
  },
  // A milk booth's badge: an original white milk drop on green over a white band. Not the real logo.
  motherdairy(c, x, y) {
    disc(c, x, y, 0x1f8a4c);
    c.rect(x + 2, y + 9, 12, 3, WHITE);
    art(c, x + 4, y + 2, ["...ww...", "...ww...", "..wwww..", ".wwwwww.", ".wwwwww.", "..wwww.."], { w: WHITE });
    c.rect(x + 3, y + 10, 10, 1, 0x13603a);
  },
};

// Paints one 16x16 frame per id, EMBLEM_COLUMNS to a row, in `order`.
export function paintEmblems(Canvas, order) {
  const missing = order.filter((id) => !Object.hasOwn(PAINTERS, id));
  if (missing.length) throw new Error(`No emblem painter for: ${missing.join(", ")}`);
  const c = new Canvas(EMBLEM_COLUMNS * EMBLEM, Math.ceil(order.length / EMBLEM_COLUMNS) * EMBLEM);
  order.forEach((id, i) => {
    PAINTERS[id](c, (i % EMBLEM_COLUMNS) * EMBLEM, Math.floor(i / EMBLEM_COLUMNS) * EMBLEM);
  });
  return c;
}
