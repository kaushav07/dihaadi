import {
  clampPosition,
  type Identity,
  MAX_PLAYERS_PER_ROOM,
  MIN_MOVE_INTERVAL_MS,
  type Position,
  type PresentPlayer,
  type ServerMessage,
} from "../shared/presence/protocol";

/** Pure room logic, kept free of workerd so it can be unit tested. */

/** Per-socket state stored as the WebSocket attachment (survives hibernation). */
export type Attachment = PresentPlayer & { lastMoveAt: number };

/** True when enough time has passed since this socket's last accepted move. */
export function moveAllowed(lastMoveAt: number, now: number): boolean {
  return now - lastMoveAt >= MIN_MOVE_INTERVAL_MS;
}

export function hasRoom(playerCount: number): boolean {
  return playerCount < MAX_PLAYERS_PER_ROOM;
}

export function spawn(identity: Identity): Attachment {
  return {
    id: identity.playerId,
    name: identity.name,
    x: 0,
    y: 0,
    facing: "down",
    lastMoveAt: 0, // so the first move is never throttled
  };
}

export type MoveResult = {
  next: Attachment;
  /** Message to tell the other Players, or null if the move was ignored. */
  broadcast: ServerMessage | null;
};

/** Apply a move: throttled, clamped, and ignored if nothing changed. */
export function applyMove(current: Attachment, move: Position, now: number): MoveResult {
  if (!moveAllowed(current.lastMoveAt, now)) return { next: current, broadcast: null };
  const p = clampPosition(move);
  if (p.x === current.x && p.y === current.y && p.facing === current.facing) {
    return { next: current, broadcast: null };
  }
  return {
    next: { ...current, ...p, lastMoveAt: now },
    broadcast: { type: "move", id: current.id, ...p },
  };
}

export function toPresent({ lastMoveAt: _, ...player }: Attachment): PresentPlayer {
  return player;
}

export function snapshotFor(selfId: string, all: Attachment[]): ServerMessage {
  return { type: "snapshot", self: selfId, players: all.map(toPresent) };
}
