# Presence (Shared World)

Players see each other live in offices, metro stations, shops and streets. There is no chat, by design.

## How it works

- `GET /api/presence/:locationId` upgrades to a WebSocket. `locationId` is kebab-case: `hub-<hub id>` for an office hub or `station-<station id>` for a metro station (ids from `data/map/`; the prefix keeps a hub and a station with the same id, such as `ito`, apart). Built by `presenceLocationId` in `src/shared/travel.ts`. Home is private and has no room.
- Each location is one `Presence` Durable Object (`src/worker/presence.ts`), reached with `getByName(locationId)`.
- Messages are defined and validated with zod in `src/shared/presence/protocol.ts`, used by both server and client.
- Pure room logic (throttle, clamping, snapshot) is in `src/worker/presence-room.ts` and unit tested without workerd.
- The client is `src/client/net/presence.ts` (`PresenceClient`): connect, reconnect with backoff, throttled position updates, and events (`snapshot`, `join`, `move`, `leave`, `error`, `status`). It does no rendering; scenes subscribe to its events. `InteriorScene` connects on entering an office or station, draws other Players with `RemotePlayers` (`src/client/game/remote-players.ts`: name label, eased movement, removed on `leave`), sends its own position every frame (the client throttles), and disconnects on leaving.

## Streets

Streets and open-air Zones (markets, landmarks) are presence locations too: `street-<kind>-<id>`, plus `-<zone>` inside a Zone (`streetLocationId` in `src/shared/presence/street.ts`). Indoor scenes keep their own rooms. To stay cheap with many Players walking about, a street client does not send positions several times a second: `PathBatcher` sends where the Player is on joining, then at most one `path` every 1.5 s holding only the turns walked since the last, and nothing while standing still. Others replay each path corner to corner at walking pace (`walkAlong` in `src/client/game/interpolate.ts`), hurrying if they fall more than a batch behind. `StreetPresence` (`src/client/game/street-presence.ts`) wires it into `StreetScene`.

## Protocol

Client to server: `{ "type": "move", "x", "y", "facing" }` (`facing` is `up|down|left|right`), or in streets `{ "type": "path", "points": [{ "x", "y" }...], "facing" }` (1 to 16 points, oldest first).

Server to client:

| type       | payload                                        | when                                          |
| ---------- | ---------------------------------------------- | --------------------------------------------- |
| `snapshot` | `self`, `players[]`                            | once, right after connecting                  |
| `join`     | `player`                                       | another Player arrived (or replaced a socket) |
| `move`     | `id`, `x`, `y`, `facing`                       | another Player moved                          |
| `path`     | `id`, `points[]`, `facing`                     | another Player walked a batch (streets)       |
| `leave`    | `id`                                           | another Player disconnected                   |
| `error`    | `code`: `room_full`, `replaced`, `bad_message` | the server is closing your socket             |

Rules: moves faster than about 5 per second per socket are ignored, coordinates are clamped to the world (`0..WORLD_MAX`), a malformed message closes the socket, at most 50 Players per location, and connecting again with the same `playerId` (a second tab) replaces the older socket.

## Identity (temporary)

The Worker identifies the Player from their session cookie (`currentPlayer` in `src/worker/auth/current-player.ts`) and refuses the upgrade with 401 when nobody is signed in. Query parameters from the browser are never trusted: the Worker forwards only the identity it looked up, and the Durable Object only trusts what the Worker forwards.

## Free-tier budget

See [ADR 0005](adr/0005-free-tier-only-hosting.md). The design keeps usage low:

- WebSocket Hibernation (`ctx.acceptWebSocket`): idle rooms are evicted from memory and incur no duration charge. Per-Player state lives in the socket attachment (`serializeAttachment`), so nothing is written to storage.
- Incoming WebSocket messages are billed at a 20:1 ratio to requests, and the 5 per second server throttle plus the client sending only when the position changed bound the cost per active Player.
- The client sends nothing while standing still; the server drops moves that change nothing.
- In streets one message carries up to 1.5 s of walking, so a walking Player costs about 0.7 incoming messages a second, and an idle one nothing.
- No periodic ticks or alarms: the room only runs when someone sends a message.

Try it against a running dev server with `node scripts/presence-smoke.mjs <base-url>`.
