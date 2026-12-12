import { useEffect, useRef, useState } from "preact/hooks";
import { type FriendAction, friendById, friendLine } from "../../../shared/social/friends";
import { type StoryHome, tellLine } from "../../../shared/social/story";
import { zoneById } from "../../../shared/world/zones";
import type { Bridge } from "../../bridge";
import { type FriendView, fetchFriends, friendAct, stampHere } from "../../net/social";
import { toast } from "../../toasts";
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
};

/**
 * The social side of the street: talking to a friend (`friend:talk`) opens what you can do together,
 * and every street or Zone entered (`world:entered`) is stamped for the collections.
 */
export function SocialWorld({ bridge }: { bridge: Bridge }) {
  const [open, setOpen] = useState<{ view: FriendView; line: string; home: StoryHome } | null>(null);
  const [busy, setBusy] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  function close() {
    if (!openRef.current) return;
    setOpen(null);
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
          setOpen({ view, home: state.home, line: tellLine(friendLine(friend, "chat", view.level), state.home) });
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

  if (!open) return null;
  const friend = friendById(open.view.id);
  if (!friend) return null;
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
