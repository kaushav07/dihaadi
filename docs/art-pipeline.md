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
| NPC sheets (six avatar-style sheets in a row)  | `public/assets/placeholder/npcs.png`    |
| Home room map (Tiled JSON)                     | `public/assets/maps/home-room.json`     |
| Asset keys                                     | `src/client/game/assets.ts`             |
| Loading                                        | `src/client/scenes/BootScene.ts`        |

Tileset tile ids (0-based; Tiled shows the same ids, the JSON stores id + 1). Ids 0-11 are indoor and used by the Tiled rooms; 12 onward are outdoor and used by the generated neighbourhoods (`src/shared/world/tiles.ts` names them). New tiles are always appended, so existing ids never move.

| Id  | Tile             | Id  | Tile                   | Id  | Tile                    |
| --- | ---------------- | --- | ---------------------- | --- | ----------------------- |
| 0   | floor            | 18  | grass                  | 36  | cafe awning \*          |
| 1   | floor alt        | 19  | grass with tufts       | 37  | signboard \*            |
| 2   | wall             | 20  | flowers                | 38  | glass curtain wall      |
| 3   | door             | 21  | water (nala)           | 39  | teal glass wall         |
| 4   | bed head         | 22  | tree \*                | 40  | glass door \*           |
| 5   | bed foot         | 23  | bush \*                | 41  | metro station wall      |
| 6   | desk             | 24  | fence \*               | 42  | metro "M" sign \*       |
| 7   | desk with laptop | 25  | wall, cream            | 43  | lamp post \*            |
| 8   | office carpet    | 26  | wall, pink             | 44  | bench \*                |
| 9   | station floor    | 27  | wall, sky blue         | 45  | auto-rickshaw, front \* |
| 10  | metro track      | 28  | roof, red clay         | 46  | auto-rickshaw, back \*  |
| 11  | ticket gate      | 29  | roof, concrete terrace | 47  | food court table \*     |
| 12  | road             | 30  | roof, green sheet      | 48  | office tower roof       |
| 13  | road, dash (h)   | 31  | water tank \*          | 49  | station roof            |
| 14  | road, dash (v)   | 32  | house door \*          | 50  | boundary wall           |
| 15  | zebra crossing   | 33  | window \*              | 51  | road with pothole       |
| 16  | footpath         | 34  | chai tapri awning \*   |     |                         |
| 17  | plaza paving     | 35  | kirana awning \*       |     |                         |

\* Overlay tiles: transparent around the object, painted on top of a ground or wall tile.

Avatar sheet rows are down, left, right, up. In each row, frame 0 is the idle pose and frames 1 and 2 are the walk steps. `npcs.png` holds six sheets in the same layout side by side (aunty, uncle, office guy, security guard, student, office woman), so it is 18 frames wide.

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
