# Art pipeline

The game is top-down 3/4 pixel art (ADR 0004). Until the official pack lands, the repo ships generated placeholder art that goes through the same pipeline.

## Tile size and scaling

- One tile is **16x16 px**. It is a single constant, `TILE_SIZE` in `src/client/game/constants.ts`; the avatar frame size and the tilemap must match it.
- Phaser runs with `pixelArt: true` and `roundPixels: true`. The camera zoom is always a **whole number** (`integerZoom` in `src/client/game/grid.ts`), the largest that fits the room, so pixels are never blurred or unevenly scaled.
- If the official pack uses a different tile size (for example 32), change `TILE_SIZE`, the avatar `frameWidth`/`frameHeight` in `BootScene`, the avatar body size in `HomeScene`, and the map and tileset sizes in Tiled together.

## Palette expectations

Match `docs/design/art-style-reference.png`: bright, saturated colours, a dark 1px outline on every object, light from the top, soft shading with 2 to 3 tones per material. Placeholder colours are flat and only mark where things go.

## Files

| Purpose                                                | Path                                    |
| ------------------------------------------------------ | --------------------------------------- |
| Tileset image (4 columns, 16px tiles)                  | `public/assets/placeholder/tileset.png` |
| Avatar sheet (3 columns x 4 rows, 16px frames)         | `public/assets/placeholder/avatar.png`  |
| NPC sheets (thirty-three avatar-style sheets in a row) | `public/assets/placeholder/npcs.png`    |
| Brand emblems (8 columns, 16px frames)                 | `public/assets/placeholder/emblems.png` |
| Home room map (Tiled JSON)                             | `public/assets/maps/home-room.json`     |
| Asset keys                                             | `src/client/game/assets.ts`             |
| Loading                                                | `src/client/scenes/BootScene.ts`        |

Tileset tile ids (0-based; Tiled shows the same ids, the JSON stores id + 1). Ids 0-11 are indoor and used by the Tiled rooms; 12-63 are outdoor and used by the generated neighbourhoods (`src/shared/world/tiles.ts` names them). New tiles are always appended, so existing ids never move.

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

Ids 52-63 are outlet shopfronts in the street; 64 onward are furniture and floors for the generated interiors (outlets and offices, `src/shared/world/venue.ts`).

| Id  | Tile               | Id  | Tile                 | Id  | Tile               |
| --- | ------------------ | --- | -------------------- | --- | ------------------ |
| 52  | shop window \*     | 70  | coffee machine \*    | 88  | bean bag \*        |
| 53  | shop door \*       | 71  | fryer \*             | 89  | ping-pong table \* |
| 54  | awning, red \*     | 72  | menu board \*        | 90  | pantry counter \*  |
| 55  | awning, green \*   | 73  | table \*             | 91  | server rack \*     |
| 56  | awning, blue \*    | 74  | chair \*             | 92  | boxes \*           |
| 57  | awning, yellow \*  | 75  | sofa \*              | 93  | storage shelf \*   |
| 58  | hotel wall         | 76  | bookshelf \*         | 94  | lift doors \*      |
| 59  | hotel entrance \*  | 77  | display case \*      | 95  | escalator          |
| 60  | mall glass wall    | 78  | reception desk \*    | 96  | tandoor \*         |
| 61  | cinema wall        | 79  | bar counter \*       | 97  | plastic table \*   |
| 62  | marquee lights \*  | 80  | bar stool \*         | 98  | blue carpet        |
| 63  | plant pot \*       | 81  | rug                  | 99  | polished concrete  |
| 64  | wooden floor       | 82  | cinema screen        | 100 | exit doors \*      |
| 65  | checker floor      | 83  | cinema seats \*      | 101 | wall plaque \*     |
| 66  | red carpet         | 84  | cubicle partition \* | 102 | back bar \*        |
| 67  | marble floor       | 85  | desk pod, monitor \* | 103 | snack counter \*   |
| 68  | interior wall      | 86  | glass meeting wall   |     |                    |
| 69  | service counter \* | 87  | whiteboard \*        |     |                    |

Ids 104-127 furnish the generated offices.

| Id  | Tile                | Id  | Tile              | Id  | Tile                |
| --- | ------------------- | --- | ----------------- | --- | ------------------- |
| 104 | office window \*    | 112 | printer \*        | 120 | manager's desk \*   |
| 105 | workstation \*      | 113 | water cooler \*   | 121 | server room door \* |
| 106 | workstation, mug \* | 114 | chai counter \*   | 122 | access turnstile \* |
| 107 | office chair \*     | 115 | foosball table \* | 123 | shop shutter \*     |
| 108 | conference table \* | 116 | washroom door \*  | 124 | suitcase \*         |
| 109 | wall TV \*          | 117 | grey carpet       | 125 | notice board \*     |
| 110 | glass door \*       | 118 | green carpet      | 126 | cafeteria table \*  |
| 111 | brand wall          | 119 | orange carpet     | 127 | visitor sofa \*     |

Ids 128-143 are reserved and left blank. Ids 144-204 are for markets, landmarks and parks (205-207 are blank):

| Id  | Tile                    | Id  | Tile                | Id  | Tile              |
| --- | ----------------------- | --- | ------------------- | --- | ----------------- |
| 144 | market stall, red \*    | 165 | handicraft stall \* | 186 | ghat steps        |
| 145 | market stall, blue \*   | 166 | sweets counter \*   | 187 | temple wall       |
| 146 | market stall, yellow \* | 167 | chai cart \*        | 188 | shikhara roof     |
| 147 | market stall, green \*  | 168 | sandstone wall      | 189 | gold dome         |
| 148 | market stall, pink \*   | 169 | rampart             | 190 | church wall       |
| 149 | clothes rack \*         | 170 | marble wall         | 191 | shoe stand \*     |
| 150 | shoe pile \*            | 171 | marble dome         | 192 | langar counter \* |
| 151 | jewellery tray \*       | 172 | archway \*          | 193 | ice-cream cart \* |
| 152 | chaat cart \*           | 173 | ruin pillar \*      | 194 | balloons \*       |
| 153 | momo steamer \*         | 174 | water channel       | 195 | picnic mat        |
| 154 | juice cart \*           | 175 | fountain \*         | 196 | bridge pylon      |
| 155 | book pile \*            | 176 | gravel path         | 197 | bridge deck       |
| 156 | spice sacks \*          | 177 | dirt trail          | 198 | railing \*        |
| 157 | phone-cover board \*    | 178 | tall grass          | 199 | eternal flame \*  |
| 158 | tarp roof \*            | 179 | rock \*             | 200 | zone gate \*      |
| 159 | crowd barrier \*        | 180 | dense trees         | 201 | hedge             |
| 160 | cycle rickshaw \*       | 181 | ledge               | 202 | lawn              |
| 161 | market floor            | 182 | lake water          | 203 | statue \*         |
| 162 | utensil stack \*        | 183 | boat \*             | 204 | sandstone floor   |
| 163 | garland stall \*        | 184 | jetty               |     |                   |
| 164 | gadget table \*         | 185 | reeds \*            |     |                   |

Ids 208-223 are reserved for other work. Ids 224-264 give each district its look (265-267 are blank):

| Id  | Tile                | Id  | Tile               | Id  | Tile              |
| --- | ------------------- | --- | ------------------ | --- | ----------------- |
| 224 | haveli wall, ochre  | 238 | mirror glass       | 252 | apartment wall    |
| 225 | haveli wall, maroon | 239 | viaduct pillar \*  | 253 | coaching board \* |
| 226 | haveli roof         | 240 | viaduct deck \*    | 254 | e-rickshaw \*     |
| 227 | jharokha \*         | 241 | builder-floor wall | 255 | ATM \*            |
| 228 | arched door \*      | 242 | balcony \*         | 256 | DTC bus stop \*   |
| 229 | cobbles             | 243 | shed wall          | 257 | paan shop \*      |
| 230 | overhead wires \*   | 244 | sawtooth roof      | 258 | sector sign \*    |
| 231 | electric pole \*    | 245 | chimney \*         | 259 | red pavers        |
| 232 | bungalow wall       | 246 | truck, front \*    | 260 | dry grass         |
| 233 | bungalow roof       | 247 | truck, back \*     | 261 | dust              |
| 234 | neem tree \*        | 248 | factory gate \*    | 262 | colonnade         |
| 235 | jamun tree \*       | 249 | society wall       | 263 | concrete wall     |
| 236 | ashoka tree \*      | 250 | boom barrier \*    | 264 | handcart \*       |
| 237 | gulmohar \*         | 251 | guard cabin \*     |     |                   |

Street booths (ids 268-271). Original designs, no real logos:

| Id  | Tile                           |
| --- | ------------------------------ |
| 268 | milk booth, badge half \*      |
| 269 | milk booth, counter half \*    |
| 270 | medical store, cross half \*   |
| 271 | medical store, counter half \* |

Mall tiles (ids 272-287):

| Id  | Tile                | Id  | Tile                  |
| --- | ------------------- | --- | --------------------- |
| 272 | mall floor, pearl   | 280 | frisking gate \*      |
| 273 | mall floor, granite | 281 | bag scanner \*        |
| 274 | mall floor, beige   | 282 | food court counter \* |
| 275 | mall floor, dusty   | 283 | mannequin \*          |
| 276 | atrium inlay        | 284 | movie poster \*       |
| 277 | shop window         | 285 | dust and cobweb \*    |
| 278 | shop fascia band    | 286 | kiosk cart \*         |
| 279 | shutter, TO LET     | 287 | box office \*         |

Mall shop and cinema tiles (ids 288-319), tileset 320 tiles / 1280px tall:

| id  | tile              | id  | tile               |
| --- | ----------------- | --- | ------------------ |
| 288 | clothes rack \*   | 304 | aisle step         |
| 289 | shoe wall \*      | 305 | popcorn machine \* |
| 290 | gadget table \*   | 306 | candy counter \*   |
| 291 | beauty counter \* | 307 | showtime board \*  |
| 292 | bookshelf \*      | 308 | mirror \*          |
| 293 | trial room \*     | 309 | SALE standee \*    |
| 294 | till \*           | 310 | shopping bags \*   |
| 295 | shop floor, wood  | 311 | toy shelf \*       |
| 296 | shop floor, white | 312 | TV wall \*         |
| 297 | cinema carpet     | 313 | perfume shelf \*   |
| 298 | cinema seat       | 314 | hall door          |
| 299 | seat, taken       | 315 | empty rack \*      |
| 300 | recliner          | 316 | dust sheet \*      |
| 301 | screen \*         | 317 | projector beam     |
| 302 | hall wall \*      | 318 | aisle runner       |
| 303 | EXIT sign \*      | 319 | hall floor         |

Seasons, festivals and street events (ids 320-351), tileset 352 tiles / 1408px tall:

| Id  | Tile                  | Id  | Tile                       |
| --- | --------------------- | --- | -------------------------- |
| 320 | puddle                | 336 | star lantern \*            |
| 321 | puddle, rippling      | 337 | tricolour bunting \*       |
| 322 | bonfire \*            | 338 | Eid lantern \*             |
| 323 | moongphali cart \*    | 339 | Chhath ghat step           |
| 324 | gola cart \*          | 340 | big screen, left \*        |
| 325 | bhutta cart \*        | 341 | big screen, right \*       |
| 326 | flower basket \*      | 342 | dharna banner \*           |
| 327 | shakarkandi cart \*   | 343 | magician's table \*        |
| 328 | kite \*               | 344 | ghodi \*                   |
| 329 | string lights \*      | 345 | band baaja \*              |
| 330 | rangoli with diyas \* | 346 | convoy car, front \*       |
| 331 | marigold garland \*   | 347 | convoy car, back \*        |
| 332 | Holi colour splash \* | 348 | kirtan flag \*             |
| 333 | pandal gate \*        | 349 | barricade \*               |
| 334 | Ravan effigy, head \* | 350 | festival stall \*          |
| 335 | Ravan effigy, body \* | 351 | angithi and chai kettle \* |

Ids 384-415 are reserved. Friends' adda (ids 416-447):

| Id  | Tile                      |
| --- | ------------------------- |
| 416 | red plastic chair \*      |
| 417 | stool with two kulhads \* |

Walking links and India Gate (ids 528-559; 448-527 left for other work), tileset 560 tiles / 2240px tall:

| Id                                                                             | Tile                                                     |
| ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| 528                                                                            | street exit: paved gap in the boundary wall, bollards    |
| 529                                                                            | green Delhi direction board on two poles \*              |
| 530                                                                            | Thandi Sadak ice-cream cart, its own snowflake emblem \* |
| Office life (ids 592-623, the rest reserved), tileset 624 tiles / 2496px tall: |

| Id  | Tile                      | Id  | Tile                          |
| --- | ------------------------- | --- | ----------------------------- |
| 592 | standing desk \*          | 600 | birthday cake \*              |
| 593 | ping-pong table, left \*  | 601 | fire extinguisher \*          |
| 594 | ping-pong table, right \* | 602 | Diwali mithai boxes \*        |
| 595 | old teak desk \*          | 603 | heritage terrazzo floor       |
| 596 | CP colonnade (wall)       | 604 | brick wall with neon          |
| 597 | balcony railing \*        | 605 | tea-coffee vending machine \* |
| 598 | arched window (wall)      | 606 | fire assembly point board \*  |
| 599 | biometric attendance \*   | 607 | your desk \*                  |

Bazaars by district, ids 624-655, tileset 656 tiles / 2624px tall:

| Id  | Tile                             |
| --- | -------------------------------- |
| 624 | export-surplus clothes heap \*   |
| 625 | pegboard of tees, Rs 100 card \* |
| 626 | lehenga mannequin \*             |
| 627 | sherwani rack \*                 |
| 628 | phone accessory wall \*          |
| 629 | suit bolts on a takht \*         |
| 630 | mehendi stool and cones \*       |
| 631 | dahi bhalle cart \*              |
| 632 | spice mounds in pans \*          |
| 633 | dry fruit sacks \*               |
| 634 | silver glass counter \*          |
| 635 | kinari reels \*                  |
| 636 | paratha tawa \*                  |
| 637 | jalebi kadhai \*                 |
| 638 | jhumka board \*                  |
| 639 | embroidered bag stack \*         |
| 640 | prayer flag stall \*             |
| 641 | laptop counter \*                |
| 642 | repair bench \*                  |
| 643 | refurb laptop stack \*           |
| 644 | kurti rack \*                    |
| 645 | cafe table and parasol \*        |
| 646 | stone paving (ground)            |
| 647 | brick lane (ground)              |
| 648 | square tiles (ground)            |
| 649 | blue tarp awning \*              |
| 650 | maroon-gold awning \*            |
| 651 | saffron awning \*                |
| 652 | prayer-flag awning \*            |
| 653 | loaded thela \*                  |
| 654 | Rs 100 price board \*            |
| 655 | sack pile \*                     |

Delhi Passport stamps, ids 736-751 (drawn inside the passport book's postmark rings, not in maps), tileset 752 tiles / 3008px tall:

| Id  | Tile                         | Id  | Tile                       |
| --- | ---------------------------- | --- | -------------------------- |
| 736 | metro train, head on \*      | 744 | India Gate arch \*         |
| 737 | buffer stop at line's end \* | 745 | sandstone minaret \*       |
| 738 | Namo Bharat train \*         | 746 | lotus on water \*          |
| 739 | steel thali \*               | 747 | Mughal dome \*             |
| 740 | momos in a steamer \*        | 748 | rupee note \*              |
| 741 | seekh kebabs \*              | 749 | gold star medal \*         |
| 742 | paratha with white butter \* | 750 | clay diya \*               |
| 743 | chaat in a leaf dona \*      | 751 | two friends \*             |

\* Overlay tiles: transparent around the object, painted on top of a ground or wall tile.

Avatar sheet rows are down, left, right, up. In each row, frame 0 is the idle pose and frames 1 and 2 are the walk steps. `npcs.png` holds thirty-three sheets in the same layout side by side, so it is 99 frames wide. The order is in `NPC_SPRITES` (`src/shared/world/tiles.ts`): 0 aunty, 1 uncle, 2 office guy, 3 security guard, 4 student, 5 office woman, 6-7 blank (reserved), 8 hawker, 9 tourist, 10 jogger, 11 priest, 12 peacock, 13 monkey, 14 nilgai, 15 deer, 16 duck, 17 dog, 18 cow, 19 kid, 20 cat, 21 pigeon, 22 dog2, 23 dog walker, 24 rickshaw wallah, 25 porter, 26 UPSC aspirant, 27 coaching tout, 28 gym bro, 29 Punjabi aunty, 30 techie, 31 DU student, 32 chai break. The animal sheets use the same rows and frames, drawn four-legged (or winged) inside 16x16.

`emblems.png` holds original 16x16 pixel badges that evoke a brand (yellow arches on red, a domino tile, a striped bucket), never a copy of a real logo. Frames follow `data/world/emblems.json`: brands, then the parody Companies, then one icon per Outlet kind, which is what any other Outlet shows. `src/shared/world/emblems.ts` matches names to frames. To add a brand, append its id to `brands` (that shifts the Company and kind frames, which are looked up by id, so nothing else changes) and add a painter in `scripts/placeholder-emblems.mjs`.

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
