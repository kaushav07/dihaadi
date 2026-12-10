# Art pipeline

The game is top-down 3/4 pixel art (ADR 0004). Until the official pack lands, the repo ships generated placeholder art that goes through the same pipeline.

## Tile size and scaling

- One tile is **16x16 px**. It is a single constant, `TILE_SIZE` in `src/client/game/constants.ts`; the avatar frame size and the tilemap must match it.
- Phaser runs with `pixelArt: true` and `roundPixels: true`. The camera zoom is always a **whole number** (`integerZoom` in `src/client/game/grid.ts`), the largest that fits the room, so pixels are never blurred or unevenly scaled.
- If the official pack uses a different tile size (for example 32), change `TILE_SIZE`, the avatar `frameWidth`/`frameHeight` in `BootScene`, the avatar body size in `HomeScene`, and the map and tileset sizes in Tiled together.

## Palette expectations

Match `docs/design/art-style-reference.png`: bright, saturated colours, a dark 1px outline on every object, light from the top, soft shading with 2 to 3 tones per material. Placeholder colours are flat and only mark where things go.

## Files

| Purpose                                        | Path                                    |
| ---------------------------------------------- | --------------------------------------- |
| Tileset image (4 columns, 16px tiles)          | `public/assets/placeholder/tileset.png` |
| Avatar sheet (3 columns x 4 rows, 16px frames) | `public/assets/placeholder/avatar.png`  |
| Home room map (Tiled JSON)                     | `public/assets/maps/home-room.json`     |
| Asset keys                                     | `src/client/game/assets.ts`             |
| Loading                                        | `src/client/scenes/BootScene.ts`        |

Tileset tile ids (0-based; Tiled shows the same ids, the JSON stores id + 1): 0 floor, 1 floor alt, 2 wall, 3 door, 4 bed head, 5 bed foot, 6 desk, 7 desk with laptop, 8 office carpet, 9 station floor, 10 metro track, 11 ticket gate.

Avatar sheet rows are down, left, right, up. In each row, frame 0 is the idle pose and frames 1 and 2 are the walk steps.

## Swapping in the official pack

1. Drop the official tileset and avatar sheet over `public/assets/placeholder/tileset.png` and `avatar.png` (or add them under `public/assets/` and update the two paths in `BootScene`). Keep the tile order above, or re-paint the map in Tiled.
2. If the tileset's size or column count changed, open `home-room.json` in Tiled and update the tileset (Tileset properties: image, tile size, columns). The tileset name must stay `tileset`, which is the key in `assets.ts`.
3. Run `npm run dev` and check the room and the walk animation.

The placeholders can be regenerated with `node scripts/generate-placeholder-art.mjs`. Do not run it after the official art is in place, as it overwrites the files.

## Editing the room in Tiled

Open `public/assets/maps/home-room.json` in [Tiled](https://www.mapeditor.org/). Layers:

- `floor`: ground tiles, no collision.
- `walls`: every tile here blocks the avatar.
- `furniture`: every tile here blocks the avatar.
- `objects` (object layer): `spawn` is where the avatar starts, `laptop` marks the tile that opens the Laptop panel (the avatar must stand next to it), `door` and `bed` are markers for later features.

Collision is "any tile on `walls` or `furniture`", so to add a blocking object, paint it on `furniture`. Click-to-move pathing uses the same rule. Keep tile layer names and object names as above; the scene looks them up by name.
