import { DurableObject } from "cloudflare:workers";
import { type Identity, identitySchema, parseClientMessage, type ServerMessage } from "../shared/presence/protocol";
import { type Attachment, applyMove, applyPath, hasRoom, snapshotFor, spawn, toPresent } from "./presence-room";

/** Close codes (4000-4999 are free for applications). */
const CLOSE_REPLACED = 4000;
const CLOSE_ROOM_FULL = 4001;
const CLOSE_BAD_MESSAGE = 4002;

/**
 * One instance per location (an office or a metro station).
 *
 * Uses the WebSocket Hibernation API: each Player's state lives in their socket's
 * attachment, so an idle room is evicted from memory and costs nothing.
 */
export class Presence extends DurableObject<Env> {
  async ping(): Promise<string> {
    return "pong";
  }

  /** The Worker has already identified the Player and put the identity in the query. */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const params = new URL(request.url).searchParams;
    const identity = identitySchema.safeParse({
      playerId: params.get("playerId"),
      name: params.get("name"),
    });
    if (!identity.success) return new Response("Bad identity", { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    this.join(server, identity.data);
    return new Response(null, { status: 101, webSocket: client });
  }

  private join(ws: WebSocket, identity: Identity) {
    // The same Player connecting again (e.g. a second tab) replaces the old socket.
    for (const old of this.sockets()) {
      if (this.attachment(old)?.id === identity.playerId) {
        this.send(old, { type: "error", code: "replaced" });
        this.drop(old, CLOSE_REPLACED, "replaced");
      }
    }
    const live = this.sockets();
    if (!hasRoom(live.length)) {
      this.send(ws, { type: "error", code: "room_full" });
      ws.close(CLOSE_ROOM_FULL, "room full");
      return;
    }
    const me = spawn(identity);
    ws.serializeAttachment(me);
    const others = live.flatMap((s) => this.attachment(s) ?? []);
    this.send(ws, snapshotFor(me.id, [...others, me]));
    this.broadcast({ type: "join", player: toPresent(me) }, ws);
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const current = this.attachment(ws);
    if (!current) return;
    const move = parseClientMessage(message);
    if (!move) {
      this.send(ws, { type: "error", code: "bad_message" });
      this.leave(ws, CLOSE_BAD_MESSAGE);
      return;
    }
    const { next, broadcast } =
      move.type === "path"
        ? applyPath(current, move.points, move.facing, Date.now())
        : applyMove(current, move, Date.now());
    if (!broadcast) return;
    ws.serializeAttachment(next);
    this.broadcast(broadcast, ws);
  }

  webSocketClose(ws: WebSocket, code: number): void {
    this.leave(ws, code);
  }

  webSocketError(ws: WebSocket): void {
    this.leave(ws, 1011);
  }

  /** Announce the Player leaving and close their socket. Safe to call twice. */
  private leave(ws: WebSocket, code: number) {
    const me = this.attachment(ws);
    ws.serializeAttachment(null);
    try {
      // 1005/1006 are reserved and cannot be sent in a close frame.
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {
      // already closed
    }
    // Rejected or replaced sockets have no attachment, so there is nothing to announce.
    if (me) this.broadcast({ type: "leave", id: me.id }, ws);
  }

  /** Close a replaced socket without announcing a leave. */
  private drop(ws: WebSocket, code: number, reason: string) {
    ws.serializeAttachment(null);
    ws.close(code, reason);
  }

  /** Sockets that completed joining (have an attachment). */
  private sockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((s) => this.attachment(s) !== null);
  }

  private attachment(ws: WebSocket): Attachment | null {
    return (ws.deserializeAttachment() as Attachment | null) ?? null;
  }

  private send(ws: WebSocket, message: ServerMessage) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // socket already gone; its close event cleans up
    }
  }

  private broadcast(message: ServerMessage, except: WebSocket) {
    const data = JSON.stringify(message);
    for (const s of this.sockets()) {
      if (s === except) continue;
      try {
        s.send(data);
      } catch {
        // closed sockets are removed by their own close event
      }
    }
  }
}
