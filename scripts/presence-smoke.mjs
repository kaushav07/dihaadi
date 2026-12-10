// Smoke test for live presence against a running dev server (Node 22+ has a global WebSocket).
// Signs in two test Players with Dev login, so it needs DEV_LOGIN=1 in .dev.vars.
// Usage: npm run dev, then: node scripts/presence-smoke.mjs [http://localhost:5173] [location-id]
const http = process.argv[2] ?? "http://localhost:5173";
const base = http.replace(/^http/, "ws");
const location = process.argv[3] ?? `smoke-${Date.now()}`;

async function devLogin(name) {
  const res = await fetch(`${http}/api/auth/dev-login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(`dev-login failed (${res.status}); is DEV_LOGIN=1 set in .dev.vars?`);
  const player = await res.json();
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return { id: player.id, cookie };
}

async function client(name) {
  const { id, cookie } = await devLogin(name);
  // Node's WebSocket (undici) accepts extra headers, so the session cookie rides along.
  const ws = new WebSocket(`${base}/api/presence/${location}`, { headers: { cookie } });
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
  return { id, ws, messages, next, opened };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok: ${msg}`);
}

const a = await client("Smoke Asha");
await a.opened;
const snapA = await a.next((m) => m.type === "snapshot");
assert(snapA.players.length === 1, "first client sees only itself in the snapshot");

const b = await client("Smoke Ravi");
await b.opened;
const snapB = await b.next((m) => m.type === "snapshot");
assert(snapB.players.length === 2, "second client snapshot lists both players");
await a.next((m) => m.type === "join" && m.player.id === b.id);
console.log("ok: first client received the join");

a.ws.send(JSON.stringify({ type: "move", x: 120, y: 340, facing: "right" }));
const moved = await b.next((m) => m.type === "move" && m.id === a.id);
assert(moved.x === 120 && moved.y === 340 && moved.facing === "right", "second client received the move");

a.ws.send(JSON.stringify({ type: "move", x: 999, y: 999, facing: "up" })); // too soon: throttled
await new Promise((r) => setTimeout(r, 300));
assert(b.messages.filter((m) => m.type === "move").length === 1, "move sent within the throttle window is ignored");

a.ws.close();
await b.next((m) => m.type === "leave" && m.id === a.id);
console.log("ok: second client received the leave");

b.ws.close();
console.log("presence smoke test passed");
