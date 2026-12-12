import { useEffect, useRef, useState } from "preact/hooks";
import { realToGame } from "../../../shared/clock";
import { type FriendAction, friendById, friendLine } from "../../../shared/social/friends";
import { outingNow, outingShare } from "../../../shared/social/plans";
import { type StoryHome, tellLine } from "../../../shared/social/story";
import { hourOf } from "../../../shared/world/hours";
import { zoneById } from "../../../shared/world/zones";
import type { Bridge } from "../../bridge";
import {
  type FriendsState,
  type FriendView,
  fetchFriends,
  friendAct,
  keepPlan,
  type Outing,
  stampHere,
} from "../../net/social";
import { toast } from "../../toasts";
import { OutingScene } from "./OutingScene";
import "./Social.css";

const ACTION_LABEL: Record<FriendAction, string> = {
  chat: "Gup-shup",
  chai: "Chai peete hain",
  eat: "Saath khaate hain",
  help: "Help karta hoon",
};

const ERRORS: Record<string, string> = {
  insufficient_funds: "Paise kam pad gaye. Agli baar.",
  already_today: "Aaj ho gaya. Kal phir.",
  already_this_week: "Is hafte ho chuka.",
  not_here: "Woh nikal gaye.",
  wrong_place: "Plan wali jagah ye nahi hai.",
  wrong_hour: "Plan ka time abhi nahi hai.",
  not_accepted: "Is plan ko haan nahi bola tha.",
  in_transit: "Raste mein ho abhi.",
};

type Plan = FriendsState["plans"][number];

/**
 * The social side of the street: talking to a friend (`friend:talk`) opens what you can do together,
 * and every street or Zone entered (`world:entered`) is stamped for the collections.
 */
export function SocialWorld({ bridge }: { bridge: Bridge }) {
  const [open, setOpen] = useState<{ view: FriendView; line: string; home: StoryHome; plan?: Plan } | null>(null);
  const [outing, setOuting] = useState<Outing | null>(null);
  const [busy, setBusy] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  function close() {
    if (!openRef.current) return;
    setOpen(null);
    setOuting(null);
    bridge.emit("dialogue:closed", undefined);
  }

  // Escape walks away from the chat, like the close button (and like the other panels).
  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);

  useEffect(
    () =>
      bridge.on("friend:talk", ({ friendId }) => {
        const friend = friendById(friendId);
        void fetchFriends().then((state) => {
          const view = state?.friends.find((f) => f.id === friendId);
          if (!state || !friend || !view) {
            bridge.emit("dialogue:closed", undefined);
            return;
          }
          // A plan said yes to, on now: they were waiting for the Player.
          const t = realToGame(Date.now());
          const plan = outingNow(state.plans, friendId, { ...t, hour: hourOf(t) });
          const line = plan ? plan.arrive : friendLine(friend, "chat", view.level);
          setOpen({ view, home: state.home, line: tellLine(line, state.home), ...(plan ? { plan } : {}) });
        });
      }),
    [bridge],
  );

  useEffect(
    () =>
      bridge.on(
        "world:entered",
        ({ zone }) => {
          const stamp = (tries: number): void => {
            void stampHere(zone).then((r) => {
              if (!r.ok) return;
              // Still on the road (the street opened a moment early): try again on arrival.
              const { arrivesAt, now } = r.body as { arrivesAt?: number; now?: number };
              if (typeof arrivesAt === "number" && typeof now === "number" && tries > 0) {
                setTimeout(() => stamp(tries - 1), Math.max(0, arrivesAt - now) + 250);
                return;
              }
              const fresh = (r.body.stamped as { kind: string; id: string }[] | undefined) ?? [];
              const z = fresh.find((s) => s.kind === "zone");
              if (z) toast(`Dilli Diary: ${zoneById(z.id)?.name ?? z.id} collect hua!`, "blue", "📔");
            });
          };
          stamp(1);
        },
        { replay: true },
      ),
    [bridge],
  );

  async function act(action: FriendAction) {
    if (!open || busy) return;
    setBusy(true);
    const r = await friendAct(open.view.id, action);
    setBusy(false);
    if (!r.ok) {
      toast(ERRORS[r.error] ?? "Abhi nahi ho paaya.", "pink", "😅");
      return;
    }
    const state = await fetchFriends();
    const view = state?.friends.find((f) => f.id === open.view.id) ?? open.view;
    setOpen({ view, home: open.home, line: String(r.body.line ?? "") });
    if (r.body.levelUp) toast(`${friendById(view.id)?.name}: ab ${view.levelName}!`, "gold", "🤝");
    bridge.emit("life:changed", undefined);
  }

  async function startOuting(plan: Plan) {
    if (busy) return;
    setBusy(true);
    const r = await keepPlan(plan.planId);
    setBusy(false);
    if (!r.ok) {
      toast(ERRORS[r.error] ?? "Abhi nahi ho paaya.", "pink", "😅");
      return;
    }
    setOuting(r.body as unknown as Outing);
    bridge.emit("life:changed", undefined);
  }

  if (!open) return null;
  const friend = friendById(open.view.id);
  if (!friend) return null;
  if (outing) return <OutingScene outing={outing} friendId={friend.id} onClose={close} />;
  const plan = open.plan;
  return (
    <div class="quest-panel" role="dialog" aria-label={friend.name}>
      <div class="quest-head">
        <span class="quest-name">
          {friend.avatar} {friend.name}
        </span>
        <span class="quest-title">
          {tellLine(friend.role, open.home)} · {open.view.levelName}
        </span>
        <button type="button" class="quest-x" aria-label="Band karo" onClick={close}>
          ×
        </button>
      </div>
      <p class="quest-line">{open.line}</p>
      <div class="quest-actions">
        {plan && (
          <button type="button" class="qg-btn qg-btn-go" disabled={busy} onClick={() => void startOuting(plan)}>
            🎈 {plan.placeName}, chalo! (aapka hissa ₹{outingShare(plan)})
          </button>
        )}
        {open.view.actions.map((a) => (
          <button
            key={a.action}
            type="button"
            class="qg-btn qg-btn-go"
            disabled={busy || a.error !== null}
            title={a.error ? (ERRORS[a.error] ?? a.error) : undefined}
            onClick={() => void act(a.action)}
          >
            {ACTION_LABEL[a.action]}
            {a.price > 0 ? ` (₹${a.price})` : ""}
          </button>
        ))}
        <button type="button" class="qg-btn" onClick={close}>
          Chalta hoon
        </button>
      </div>
    </div>
  );
}
