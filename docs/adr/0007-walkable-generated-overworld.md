# 0007: A walkable overworld, generated per place

## Status

Accepted.

## Context

Players found the game dull: Home is one room, and everything else is a metro map with dots. The owner wants the world to feel like a classic GBA top-down RPG: you step out of your door onto a street, walk past shops and people who talk to you, go through doors into buildings, and travel on to other parts of Delhi NCR.

The map data already lists every place a Player can be: 89 residential Areas, 31 office hubs and 275 metro stations. Drawing hundreds of street maps by hand is not possible for a one-person, zero-budget project.

## Decision

- Every place gets an **outdoor neighbourhood** that the client **generates deterministically from the place's id**. The same place always looks the same, for every Player, with no map files to store or download.
- The neighbourhood's **theme follows the place's kind**:
  - **Residential Area:** lanes, PGs and houses, a kirana shop, a chai tapri, a small park, and the Player's own building (only in their Home Area).
  - **Office hub:** office towers, a food court, a café and an auto stand.
  - **Metro station:** an exit plaza around the station building.
- **Doors** lead into the existing interiors: the Player's building leads to Home, an office tower to the hub's office, and the station building to the station interior.
- **Moving between places stays on the metro** (fares, trip times, the World Clock). Walking edges between adjacent places (`walking-links.json`) may become street exits later.
- **Movement is grid-based, GBA style**: one tile per step, four directions, and the camera follows the Player at a whole-number zoom.
- **People:** non-player characters wander and talk in a bottom dialogue box. Their lines are data (Hinglish, satirical), never hard-coded.
- **The server's location model does not change.** Being "at" a hub or station means being in its neighbourhood or inside it; the client decides which. Presence stays per place.
- **Art stays original.** The look is inspired by GBA-era top-down RPGs, but the tiles, characters and places are Dihaadi's own. Nothing is copied from any existing game.

## Consequences

- Generation needs to be pure, seeded and unit-tested: same id, same map; always walkable; every door reachable.
- The placeholder tileset gains outdoor tiles. The official art pack (#8) must cover them too.
- Hand-made landmarks (for example India Gate, or the Cyber Hub fountain) can later be added as overrides on top of the generated base.
