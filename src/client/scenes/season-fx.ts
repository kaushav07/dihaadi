import type Phaser from "phaser";
import type { Season } from "../../shared/seasons/season";
import type { WorldDay } from "../../shared/seasons/today";
import type { Weather } from "../../shared/seasons/weather";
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
    g.fillStyle(0xffffff, 0.35).fillEllipse(32, 12, 64, 24);
    g.fillStyle(0xffffff, 0.35).fillEllipse(32, 12, 40, 14);
  });
}

/** Paints the season and weather over a street of `w` by `h` pixels. */
export function drawSeasonFx(scene: Phaser.Scene, day: WorldDay, w: number, h: number): void {
  const pad = 64 * 16;
  const tint = WEATHER_TINT[day.weather] ?? TINT[day.season];
  const wash = scene.add
    .graphics()
    .setDepth(DEPTH)
    .fillStyle(tint.color, tint.alpha)
    .fillRect(-pad, -pad, w + pad * 2, h + pad * 2);
  textures(scene);
  const still = reducedMotion();
  const { width, height } = scene.scale;

  if (day.weather === "fog") {
    // Banks of fog drifting across the screen.
    for (let i = 0; i < 7; i++) {
      const bank = scene.add
        .image((i * width) / 5, ((i * 37) % 100) * (height / 100), "fx-fog")
        .setScrollFactor(0)
        .setDepth(DEPTH + 0.5)
        .setScale(2 + (i % 3))
        .setAlpha(0.7);
      if (!still)
        scene.tweens.add({
          targets: bank,
          x: bank.x + 60 + i * 10,
          duration: 9000 + i * 1300,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
    }
  }
  if (still) return;

  if (day.weather === "rain" || day.weather === "drizzle") {
    scene.add
      .particles(0, -8, "fx-rain", {
        x: { min: -20, max: width + 20 },
        lifespan: 900,
        speedY: { min: 260, max: 340 },
        speedX: -40,
        quantity: day.weather === "rain" ? 4 : 1,
        frequency: 30,
        alpha: { start: 0.8, end: 0.3 },
      })
      .setScrollFactor(0)
      .setDepth(DEPTH + 0.5);
  }
  if (day.season === "spring") {
    scene.add
      .particles(0, -6, "fx-petal", {
        x: { min: 0, max: width },
        lifespan: 7000,
        speedY: { min: 14, max: 26 },
        speedX: { min: -12, max: 12 },
        rotate: { min: 0, max: 360 },
        frequency: 380,
        alpha: { start: 1, end: 0.4 },
      })
      .setScrollFactor(0)
      .setDepth(DEPTH + 0.5);
  }
  if (day.season === "autumn") {
    scene.add
      .particles(0, -6, "fx-leaf", {
        x: { min: 0, max: width },
        lifespan: 8000,
        speedY: { min: 10, max: 20 },
        speedX: { min: -16, max: 6 },
        rotate: { min: 0, max: 360 },
        frequency: 1100,
      })
      .setScrollFactor(0)
      .setDepth(DEPTH + 0.5);
  }
  if (day.weather === "heat") {
    // Heat shimmer: the warm wash breathes, and faint wavy bands rise off the road.
    scene.tweens.add({ targets: wash, alpha: 0.55, duration: 1400, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    for (let i = 0; i < 4; i++) {
      const band = scene.add
        .rectangle(width / 2, height - i * (height / 4), width + 40, 3, 0xfff1d6, 0.12)
        .setScrollFactor(0)
        .setDepth(DEPTH + 0.5);
      scene.tweens.add({
        targets: band,
        y: band.y - height / 4,
        x: { from: band.x - 6, to: band.x + 6 },
        alpha: 0,
        duration: 2600,
        delay: i * 650,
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
