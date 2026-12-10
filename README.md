# Dihaadi (दिhaadi)

_Berozgaari se Boss tak._

A satirical office-life game set in Delhi NCR: work at parody Companies, build a CV, grow a network on LinkedOut, and climb, switch or found your way through a career.

## Run locally

Needs Node.js 22.18 or later.

```sh
npm install
npm run dev      # game + API at http://localhost:5173, with local D1 and Durable Objects
npm test         # unit tests
npm run typecheck
```

`/api/health` should return `{"ok":true,"db":true,"presence":true}`.

## Docs

- [CONTEXT.md](CONTEXT.md): the game's language (read this first)
- [docs/adr](docs/adr): decisions and why
- [docs/roadmap.md](docs/roadmap.md): what's planned
