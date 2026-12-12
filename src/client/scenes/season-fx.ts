import type Phaser from "phaser";
import type { Season } from "../../shared/seasons/season";
import type { WorldDay } from "../../shared/seasons/today";
import type { Weather } from "../../shared/seasons/weather";
import { T } from "../../shared/world/tiles";
import { ASSETS } from "../game/assets";
import { TILE_SIZE } from "../game/constants";
import { reducedMotion } from "../juice";

/**
 * The season over a street, done cheaply: a tint across the map, and a few screen-fixed
 * particles or drifting shapes for fog, rain, heat shimmer, spring petals and autumn leaves.
 * Depth 39 sits under the night wash (40) and over everyone in the street.
 */
const TINT: Record<Season, { color: number; alpha: number }> = {
  winter: { color: 0xd6e4ff, alpha: 0.1 },
  spring: { color: 0xffd6e8, alpha: 0.06 },
  summer: { color: 0xffb347, alpha: 0.1 },
  monsoon: { color: 0x5f7f8f, alpha: 0.16 },
  autumn: { color: 0xffc971, alpha: 0.07 },
};

const WEATHER_TINT: Partial<Record<Weather, { color: number; alpha: number }>> = {
  heat: { color: 0xff9f43, alpha: 0.14 },
  rain: { color: 0x4a6572, alpha: 0.22 },
  fog: { color: 0xe8edf2, alpha: 0.16 },
};

const DEPTH = 39;

/** Small textures for the particles, made once per game. */
function textures(scene: Phaser.Scene): void {
  const make = (key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) => {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({}, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  };
  make("fx-rain", 1, 6, (g) => g.fillStyle(0xcfe8ff, 1).fillRect(0, 0, 1, 6));
  make("fx-petal", 3, 3, (g) => g.fillStyle(0xffb3c7, 1).fillRect(0, 1, 3, 1).fillRect(1, 0, 1, 3));
  make("fx-leaf", 3, 2, (g) => g.fillStyle(0xe07a2f, 1).fillRect(0, 0, 3, 2));
  make("fx-fog", 64, 24, (g) => {
    // Soft edges: rings of thin white, thicker toward the middle.
    for (let i = 0; i < 5; i++) g.fillStyle(0xffffff, 0.16).fillEllipse(32, 12, 64 - i * 11, 24 - i * 4);
  });
}

/**
 * Paints the season and weather over a street of `w` by `h` pixels. Fog and shimmer lie over
 * the whole map; rain, petals and leaves fall round `follow` (the Player), wherever they walk.
 */
export function drawSeasonFx(
  scene: Phaser.Scene,
  day: WorldDay,
  w: number,
  h: number,
  follow: Phaser.GameObjects.Components.Transform,
): void {
  const pad = 64 * 16;
  const tint = WEATHER_TINT[day.weather] ?? TINT[day.season];
  const wash = scene.add
    .graphics()
    .setDepth(DEPTH)
    .fillStyle(tint.color, tint.alpha)
    .fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
  textures(scene);
  const still = reducedMotion();
  // Spots spread over the map on a jittered grid, the same every time.
  const spread = (cellW: number, cellH: number, cap: number) => {
    const out: { x: number; y: number; i: number }[] = [];
    for (let y = 0; y < h + cellH; y += cellH)
      for (let x = 0; x < w + cellW; x += cellW) {
        const i = out.length;
        out.push({ x: x + ((i * 53) % cellW) - cellW / 2, y: y + ((i * 29) % cellH) - cellH / 2, i });
      }
    return out.slice(0, cap);
  };

  if (day.weather === "fog") {
    // Banks of fog drifting slowly across the street.
    for (const { x, y, i } of spread(96, 56, 120)) {
      const bank = scene.add
        .image(x, y, "fx-fog")
        .setDepth(DEPTH + 0.5)
        .setScale(1.5 + (i % 3) * 0.5)
        .setAlpha(0.85);
      if (!still)
        scene.tweens.add({
          targets: bank,
          x: x + 30 + (i % 5) * 8,
          duration: 9000 + (i % 7) * 1300,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
    }
  }
  if (still) return;

  // An emitter that follows ignores its x/y ops, so drops, petals and leaves come from an emit
  // zone instead: anywhere over the view round the Player, with a margin.
  const cam = scene.cameras.main;
  const viewW = cam.width / cam.zoom + 160;
  const viewH = cam.height / cam.zoom + 160;
  const overView = {
    getRandomPoint: (p: Phaser.Types.Math.Vector2Like) => {
      p.x = (Math.random() - 0.5) * viewW;
      p.y = (Math.random() - 0.5) * viewH;
      return p;
    },
  };
  const fall = (key: string, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) => {
    const emitter = scene.add
      .particles(0, 0, key, { emitZone: { type: "random", source: overView }, ...config })
      .setDepth(DEPTH + 0.5);
    emitter.startFollow(follow);
  };
  if (day.weather === "rain" || day.weather === "drizzle")
    fall("fx-rain", {
      lifespan: 1100,
      speedY: { min: 260, max: 340 },
      speedX: -40,
      // Enough drops for the whole view: about one per 40 by 40 pixels at any moment.
      quantity: Math.ceil(((viewW * viewH) / 1600 / 1100) * 30 * (day.weather === "rain" ? 1 : 0.25)),
      frequency: 30,
      alpha: { start: 0.8, end: 0.3 },
    });
  if (day.season === "spring")
    fall("fx-petal", {
      lifespan: 9000,
      speedY: { min: 14, max: 26 },
      speedX: { min: -12, max: 12 },
      rotate: { min: 0, max: 360 },
      frequency: 260,
      alpha: { start: 1, end: 0.4 },
    });
  if (day.season === "autumn")
    fall("fx-leaf", {
      lifespan: 10000,
      speedY: { min: 10, max: 20 },
      speedX: { min: -16, max: 6 },
      rotate: { min: 0, max: 360 },
      frequency: 900,
    });
  if (day.weather === "heat") {
    // Heat shimmer: the warm wash breathes, and faint wavy bands rise off the road.
    scene.tweens.add({ targets: wash, alpha: 0.55, duration: 1400, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    for (const { x, y, i } of spread(160, 48, 80)) {
      const band = scene.add.rectangle(x, y, 90, 2, 0xfff1d6, 0.14).setDepth(DEPTH + 0.5);
      scene.tweens.add({
        targets: band,
        y: y - 24,
        x: { from: x - 4, to: x + 4 },
        alpha: 0,
        duration: 2600,
        delay: (i % 4) * 650,
        repeat: -1,
      });
    }
  }
}

/** Holi: everyone in the street has a little colour on them. */
export function holiColours(sprites: Phaser.GameObjects.Sprite[], seed: number): void {
  const colours = [0xff8fc8, 0x9ee493, 0xffe066, 0x8ecae6, 0xffb38a];
  sprites.forEach((s, i) => {
    if ((i + seed) % 4 !== 3) s.setTint(colours[(i + seed) % colours.length] as number);
  });
}

/** How a festival decoration moves: kites bob on the breeze, lights and lanterns twinkle. */
export type DecorMotion = "bob" | "twinkle";

const MOTION: ReadonlyMap<number, DecorMotion> = new Map([
  [T.kite, "bob"],
  [T.stringLights, "twinkle"],
  [T.starLantern, "twinkle"],
  [T.eidLantern, "twinkle"],
]);

/** Whether a deco tile moves, and how; null for one that sits still. */
export function decorMotion(id: number): DecorMotion | null {
  return MOTION.get(id) ?? null;
}

/**
 * Which of two twinkle phases a light at (x, y) is in, so neighbouring bulbs alternate
 * like a real string instead of all blinking at once.
 */
export function twinklePhase(x: number, y: number): 0 | 1 {
  return (x + y) % 2 === 0 ? 0 : 1;
}

/**
 * Brings the moving decorations to life, cheaply: each is drawn as an image (not a layer
 * tile), kites share one gentle bob per kite with a staggered start, and lights share just
 * two alpha tweens (one per phase). No new art, no per-frame code. Reduced motion: still.
 */
export function animateDecor(
  scene: Phaser.Scene,
  items: { id: number; x: number; y: number }[],
  frame: (id: number) => string,
  texture: string,
  tile: number,
  depth: number,
): void {
  const still = reducedMotion();
  const phases: [Phaser.GameObjects.Image[], Phaser.GameObjects.Image[]] = [[], []];
  items.forEach(({ id, x, y }, i) => {
    const img = scene.add.image(x * tile + tile / 2, y * tile + tile / 2, texture, frame(id)).setDepth(depth);
    const motion = decorMotion(id);
    if (still || !motion) return;
    if (motion === "twinkle") phases[twinklePhase(x, y)].push(img);
    else
      scene.tweens.add({
        targets: img,
        y: img.y - 2,
        duration: 900 + (i % 3) * 150,
        delay: (i * 230) % 900,
        ease: "Sine.easeInOut",
        yoyo: true,
        repeat: -1,
      });
  });
  phases.forEach((group, p) => {
    if (group.length === 0) return;
    scene.tweens.add({
      targets: group,
      alpha: 0.45,
      duration: 700,
      delay: p * 700,
      ease: "Stepped",
      easeParams: [2],
      yoyo: true,
      repeat: -1,
    });
  });
}

/** A frame name for one tile of the tileset image, registered on first use, for drawing a tile as an image. */
export function tileFrame(scene: Phaser.Scene, id: number): string {
  const texture = scene.textures.get(ASSETS.tileset);
  const name = `tile-${id}`;
  if (!texture.has(name))
    texture.add(name, 0, (id % 4) * TILE_SIZE, Math.floor(id / 4) * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  return name;
}
