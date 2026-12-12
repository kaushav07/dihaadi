# NCR Map data

The NCR Map (see [ADR 0002](../../docs/adr/0002-stylised-ncr-map.md)): cities, the areas where a Home can be, work hubs, and the Delhi Metro. The schema is in `src/shared/schema/map.ts`; `src/shared/map.ts` loads it all as `ncrMap`.

| File                 | What it holds                                                                        |
| -------------------- | ------------------------------------------------------------------------------------ |
| `cities.json`        | Delhi, Noida, Greater Noida, Ghaziabad, Gurugram, Faridabad, Meerut                  |
| `stations.json`      | Every metro station: id, name, old names (`aliases`), map position                   |
| `lines/<line>.json`  | One metro line or branch: colour, operator, station ids in order                     |
| `walking-links.json` | Walks between stations that share no line (e.g. Noida Sector 51 - 52)                |
| `street-walks.json`  | Streets next door on foot (e.g. Lajpat Nagar - Defence Colony), with the real metres |
| `areas/<city>.json`  | Areas where a Home can be, with their nearest station(s)                             |
| `hubs/<city>.json`   | Work hubs, with a map position and their nearest station(s)                          |

## Rules

- Ids are kebab-case and never change once added; other files refer to them.
- An interchange is one station id listed on two or more lines. Do not add a second station with the same name.
- A branch is its own line file with `branchOf` set (`blue-branch`, `green-branch`, `magenta-north`).
- A line may end on a station it already passed to close a loop: the Pink Line ends back at Maujpur - Babarpur, Rapid Metro back at Sikanderpur.
- `npm test` checks the schema, that every reference exists, the interchanges, and that every station can be reached from Rajiv Chowk.

## Street walks

`street-walks.json` joins two streets (`area:<id>`, `hub:<id>` or `station:<id>`) that really are next door, so the Player can walk off one street's edge into the other (`src/shared/walks.ts`). `metres` is the real walking distance; the walk takes one World Clock minute per 80 m (at least 3) and is free. The exit sits on the edge facing the other place on the map; an Area with its own `x`/`y` uses that, else its first station's. Only add a pair when you could walk it in under half an hour without crossing another listed place.

## Map positions

`x` and `y` are on a 0-1000 grid, roughly geographic (east is right, south is down). From a real latitude and longitude:

```
x = round((lon - 76.88) * cos(28.5°) * 1625)
y = round((28.80 - lat) * 1625)
```

## Travel

`src/shared/metro.ts` routes trips over this data: the quickest path over lines, interchanges and walking links, 2 World Clock minutes per stop, 5 per change of line, 8 per walking link, plus 10 to walk between a Home or hub and its station (`src/shared/travel.ts`). The fare is one DMRC-style distance band for the distance ridden, in whole rupees (August 2025 bands: up to 2 km ₹11, 5 km ₹21, 12 km ₹32, 21 km ₹43, 32 km ₹54, more ₹64), applied to every operator except Namo Bharat and the Airport Express, which have their own fare tables and quicker stops (`data/metro/fare-tables.json`, `src/shared/metro-fares.ts`); a trip that uses them pays their table fare on top of the bands for the rest. Namo Bharat also sells a premium coach at about 1.2x (rounded to ₹10, at least ₹30) when boarding. `POST /api/travel` charges it from the Life's bank balance; `GET /api/location` reports where the Player is, with arrival worked out from timestamps.

## Fare check

Checked on 10 December 2026. The official fare table on delhimetrorail.com loads its chart with JavaScript, so it could not be read from here. The bands were instead checked against press coverage of DMRC's revision effective 25 August 2025, which all agree on the weekday slabs (up to 2 km ₹11, 2-5 km ₹21, 5-12 km ₹32, 12-21 km ₹43, 21-32 km ₹54, over 32 km ₹64), for example [Business Today, 25 August 2025](https://www.businesstoday.in/amp/india/story/delhi-metro-fare-hike-dmrc-increases-prices-by-up-to-rs-4-from-aug-25-check-details-490867-2025-08-25). The bands in `src/shared/metro.ts` match, so they are unchanged. The same reports give lower Sunday and national-holiday fares (₹11 up to 5 km, ₹21 for 5-12 km, ₹32 for 12-21 km, ₹43 for 21-32 km, ₹54 beyond); the game does not model them. Re-check against the official chart at <https://www.delhimetrorail.com/fare-structure> when it can be read.

## Source

As of 10 December 2026. Stations, their order and positions come from the Delhi Metro, Noida Metro and Rapid Metro Gurugram route relations in [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors, ODbL), with names tidied (line suffixes dropped, sponsor names replaced by place names) and old names kept as `aliases`. Lines and sections still under construction are left out. The Delhi-Meerut RRTS (Namo Bharat, NCRTC, whole corridor open since February 2026) is included as `lines/namo-bharat.json` so it routes like a metro line; Meerut lies past the grid's top-right corner, so the corridor past Duhai is drawn shorter than life: Muradnagar and Modinagar stay in Ghaziabad, and Meerut South to Modipuram make up Meerut, its own city (island) tucked into the top-right corner. Its positions are hand-placed from the real stations, not from OpenStreetMap. Areas and hubs are hand-picked; their nearest stations are judgement calls, not survey data.

## Licence

The station lists, order and positions in this folder are derived from OpenStreetMap, so this folder is licensed under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not the CC BY 4.0 that covers the project's other data. Credit "© OpenStreetMap contributors" wherever the map is shown.
