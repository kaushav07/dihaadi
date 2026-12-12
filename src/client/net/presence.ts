import {
  type ErrorCode,
  MIN_MOVE_INTERVAL_MS,
  type Point,
  type Position,
  type PresentPlayer,
  parseServerMessage,
} from "../../shared/presence/protocol";
import type { PathBatch } from "../../shared/presence/street";

/** Events a scene can listen to. No rendering happens here. */
export type PresenceEvents = {
  snapshot: { self: string; players: PresentPlayer[] };
  join: PresentPlayer;
  move: { id: string } & Position;
  /** Another Player walked these points (streets), ending facing `facing`. */
  path: { id: string; points: Point[]; facing: Position["facing"] };
  leave: { id: string };
  /** The server refused or replaced us; the client will not reconnect on its own. */
  error: ErrorCode;
  status: "connecting" | "open" | "closed";
};

type Listener<K extends keyof PresenceEvents> = (event: PresenceEvents[K]) => void;

/** Server close codes after which reconnecting is pointless (see presence.ts in the worker). */
const FATAL_CLOSE_CODES = new Set([4000, 4001, 4002]);

const BACKOFF_BASE_MS = 500;
const BACKOFF_MAX_MS = 15_000;

/** Exponential backoff with full jitter. `random` is injectable for tests. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** attempt);
  return Math.round(ceiling / 2 + (random() * ceiling) / 2);
}

export function samePosition(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y && a.facing === b.facing;
}

export type PresenceClientOptions = {
  locationId: string;
  /**
   * Ignored by the server, which identifies the Player from the session cookie
   * (docs/presence.md); kept only for older callers. Leave out in new code.
   */
  playerId?: string;
  name?: string;
  /** Defaults to the current page's host. */
  baseUrl?: string;
  /** Injectable for tests. */
  createSocket?: (url: string) => WebSocket;
};

export class PresenceClient {
  private socket: WebSocket | null = null;
  private listeners = new Map<keyof PresenceEvents, Set<Listener<never>>>();
  private attempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private lastSent: Position | null = null;
  private lastSentAt = 0;
  private pending: Position | null = null;
  private latest: Position | null = null;
  private stopped = true;

  constructor(private readonly options: PresenceClientOptions) {}

  on<K extends keyof PresenceEvents>(type: K, listener: Listener<K>): () => void {
    const set = this.listeners.get(type) ?? new Set<Listener<never>>();
    this.listeners.set(type, set);
    set.add(listener as Listener<never>);
    return () => {
      set.delete(listener as Listener<never>);
    };
  }

  connect(): void {
    this.stopped = false;
    this.open();
  }

  disconnect(): void {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.sendTimer);
    this.pending = null;
    this.socket?.close(1000, "leaving");
    this.socket = null;
    this.emit("status", "closed");
  }

  /**
   * Tell the server where the Player is. Call it as often as you like (e.g. every frame):
   * nothing is sent unless the position changed, and at most ~5 updates go out per second.
   */
  updatePosition(position: Position): void {
    if (this.lastSent && samePosition(this.lastSent, position)) return;
    this.latest = position;
    this.pending = position;
    this.flushSoon();
  }

  /**
   * Send a batched street path now (see `PathBatcher`, which decides how often). Dropped while not
   * connected: on reconnecting the caller starts its batches over from where the Player is.
   */
  sendPath(batch: PathBatch): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: "path", ...batch }));
  }

  private flushSoon() {
    if (this.sendTimer !== undefined) return;
    const wait = Math.max(0, this.lastSentAt + MIN_MOVE_INTERVAL_MS - Date.now());
    this.sendTimer = setTimeout(() => {
      this.sendTimer = undefined;
      this.flush();
    }, wait);
  }

  private flush() {
    const next = this.pending;
    this.pending = null;
    if (!next || this.socket?.readyState !== WebSocket.OPEN) return;
    if (this.lastSent && samePosition(this.lastSent, next)) return;
    this.socket.send(JSON.stringify({ type: "move", ...next }));
    this.lastSent = next;
    this.lastSentAt = Date.now();
  }

  private open() {
    const url = this.url();
    this.emit("status", "connecting");
    const socket = (this.options.createSocket ?? ((u) => new WebSocket(u)))(url);
    this.socket = socket;

    socket.addEventListener("open", () => {
      this.attempts = 0;
      // Server places us at its spawn point; resend our real position after a reconnect.
      this.lastSent = null;
      this.emit("status", "open");
      if (this.latest) this.updatePosition(this.latest);
    });
    socket.addEventListener("message", (event) => {
      const message = parseServerMessage(event.data);
      if (!message) return;
      switch (message.type) {
        case "snapshot":
          this.emit("snapshot", { self: message.self, players: message.players });
          break;
        case "join":
          this.emit("join", message.player);
          break;
        case "move": {
          const { type: _, ...move } = message;
          this.emit("move", move);
          break;
        }
        case "path":
          this.emit("path", { id: message.id, points: message.points, facing: message.facing });
          break;
        case "leave":
          this.emit("leave", { id: message.id });
          break;
        case "error":
          this.stopped = true;
          this.emit("error", message.code);
          break;
      }
    });
    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.emit("status", "closed");
      if (this.stopped || FATAL_CLOSE_CODES.has(event.code)) return;
      this.reconnectTimer = setTimeout(() => this.open(), backoffDelay(this.attempts++));
    });
  }

  private url(): string {
    const { locationId, playerId, name, baseUrl } = this.options;
    const base = new URL(baseUrl ?? window.location.href);
    base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
    base.pathname = `/api/presence/${locationId}`;
    base.search = playerId && name ? new URLSearchParams({ playerId, name }).toString() : "";
    return base.toString();
  }

  private emit<K extends keyof PresenceEvents>(type: K, event: PresenceEvents[K]) {
    for (const listener of this.listeners.get(type) ?? []) (listener as Listener<K>)(event);
  }
}
