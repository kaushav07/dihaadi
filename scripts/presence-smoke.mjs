// Smoke test for live presence against a running dev server (Node 22+ has a global WebSocket).
// Usage: npm run dev, then: node scripts/presence-smoke.mjs [http://localhost:5173] [location-id]
const base = (process.argv[2] ?? "http://localhost:5173").replace(/^http/, "ws");
const location = process.argv[3] ?? `smoke-${Date.now()}`;

function client(playerId, name) {
  const ws = new WebSocket(`${base}/api/presence/${location}?playerId=${playerId}&name=${name}`);
  const messages = [];
  const waiters = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    messages.push(m);
    for (const w of [...waiters]) {
      if (!w.test(m)) continue;
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(m);
    }
  });
  const next = (test, ms = 3000) =>
    new Promise((resolve, reject) => {
      const found = messages.find(test);
      if (found) return resolve(found);
      waiters.push({ test, resolve });
      setTimeout(() => reject(new Error(`timeout waiting in ${name}`)), ms);
    });
  const opened = new Promise((r) => ws.addEventListener("open", r));
  return { ws, messages, next, opened };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok: ${msg}`);
}

const a = client("smoke-a", "Asha");
await a.opened;
const snapA = await a.next((m) => m.type === "snapshot");
assert(snapA.players.length === 1, "first client sees only itself in the snapshot");

const b = client("smoke-b", "Ravi");
await b.opened;
const snapB = await b.next((m) => m.type === "snapshot");
assert(snapB.players.length === 2, "second client snapshot lists both players");
await a.next((m) => m.type === "join" && m.player.id === "smoke-b");
console.log("ok: first client received the join");

a.ws.send(JSON.stringify({ type: "move", x: 120, y: 340, facing: "right" }));
const moved = await b.next((m) => m.type === "move" && m.id === "smoke-a");
assert(moved.x === 120 && moved.y === 340 && moved.facing === "right", "second client received the move");

a.ws.send(JSON.stringify({ type: "move", x: 999, y: 999, facing: "up" })); // too soon: throttled
await new Promise((r) => setTimeout(r, 300));
assert(b.messages.filter((m) => m.type === "move").length === 1, "move sent within the throttle window is ignored");

a.ws.close();
await b.next((m) => m.type === "leave" && m.id === "smoke-a");
console.log("ok: second client received the leave");

b.ws.close();
console.log("presence smoke test passed");
