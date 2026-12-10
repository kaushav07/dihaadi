# Phaser for the game, Preact for the UI, one Cloudflare Worker for everything

The game world (Home, offices, metro stations, the NCR Map) is drawn with Phaser, because it ships tilemaps from the Tiled editor, collisions, camera follow, scenes and a pixel-art mode out of the box, and has the most tutorials for contributors. Menus and text-heavy screens (LinkedOut, the laptop, payslips, forms) are Preact components laid over the game canvas as ordinary DOM, which is far easier to build and make accessible than UI drawn inside a canvas.

One Worker serves the static front end, the Hono API and the Durable Objects for live presence, with D1 accessed through Drizzle. Everything is TypeScript, built with Vite and the Cloudflare Vite plugin, and tested with Vitest. The code lives in one package with three folders: `src/client` (Phaser and Preact), `src/worker` (API and Durable Objects) and `src/shared` (rules both sides must agree on, such as the World Clock and pay).

## Considered Options

- PixiJS: rejected, as it only renders; tilemaps, collisions, scenes and input would all be ours to build.
- Kaplay: rejected, as its tilemap support and community are smaller and large maps are slower.
- Plain canvas: rejected, as everything would be hand-built.
- React or Svelte for the UI: Preact gives React's API, which most contributors know, at a fraction of the size.
- A multi-package monorepo: rejected for now as more setup than a small contributor project needs.
