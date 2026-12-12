import { useEffect, useRef, useState } from "preact/hooks";
import { actCounts, visitReached } from "../../../shared/quests/engine";
import { questById, quests } from "../../../shared/quests/quests";
import type { Quest } from "../../../shared/schema/quests";
import type { Bridge } from "../../bridge";
import { acceptQuest, completeQuest, type QuestProof } from "../../net/api";
import { toast } from "../../toasts";
import { ChaiRush } from "./games/ChaiRush";
import { KitePatang } from "./games/KitePatang";
import { TrafficJam } from "./games/TrafficJam";
import { focusOnMount } from "./games/types";
import { WifiFix } from "./games/WifiFix";
import "./Quests.css";
import { addProgress, questState, questStatus, refreshQuests } from "./store";

type View =
  | { at: "offer" }
  | { at: "brief" }
  | { at: "progress" }
  | { at: "done" }
  | { at: "play"; attempt: number }
  | { at: "choice"; reply: { text: string; correct: boolean } | null }
  | { at: "result"; reward: number; line: string | null }
  | { at: "failed"; text: string };

const ERRORS: Record<string, string> = {
  not_here: "Ye aadmi ab yahan nahi hai.",
  wrong_hour: "Time nikal gaya, ab ye kaam nahi hai.",
  in_transit: "Pehle pahunch toh jao.",
  already_accepted: "Ye kaam aaj tum le chuke ho.",
  already_done: "Ye kaam aaj ho chuka hai.",
};

/** Hands in a finished objective: the server checks it and pays once. Tells the HUD and the game. */
async function handIn(bridge: Bridge, quest: Quest, proof: QuestProof) {
  const result = await completeQuest(quest.id, proof);
  if (result.ok) {
    bridge.emit("life:changed", undefined);
    await refreshQuests();
    bridge.emit("quests:changed", undefined);
  }
  return result;
}

/**
 * Side quests. Listens for `quest:talk` (the Player spoke to a giver) and opens the offer, the task or the
 * thanks; and quietly finishes visit and act objectives from `world:entered` and `world:act`. The street
 * stands still while a panel is open, until it sends `dialogue:closed`.
 */
export function Quests({ bridge }: { bridge: Bridge }) {
  const [open, setOpen] = useState<{ quest: Quest; view: View } | null>(null);
  const [busy, setBusy] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    void refreshQuests().then(() => bridge.emit("quests:changed", undefined));
  }, [bridge]);

  function close() {
    if (!openRef.current) return;
    setOpen(null);
    bridge.emit("dialogue:closed", undefined);
  }

  useEffect(
    () =>
      bridge.on("quest:talk", ({ questId }) => {
        const quest = questById(questId);
        if (!quest) {
          bridge.emit("dialogue:closed", undefined);
          return;
        }
        void refreshQuests().then(() => {
          const status = questStatus(questId);
          const view: View =
            status === "done"
              ? { at: "done" }
              : status === "none"
                ? { at: "offer" }
                : quest.objective.kind === "minigame"
                  ? { at: "play", attempt: 0 }
                  : quest.objective.kind === "choice"
                    ? { at: "choice", reply: null }
                    : { at: "progress" };
          setOpen({ quest, view });
        });
      }),
    [bridge],
  );

  // Visit objectives finish when the Player arrives somewhere (or walks into a Zone).
  useEffect(
    () =>
      bridge.on(
        "world:entered",
        ({ place, zone }) => {
          for (const q of quests) {
            if (questStatus(q.id) !== "accepted" || !visitReached(q.objective, place, zone)) continue;
            void handIn(bridge, q, {}).then((r) => {
              if (r.ok) toast(`${q.title}: ho gaya! +₹${r.reward}`, "green", "✅");
            });
          }
        },
        { replay: true },
      ),
    [bridge],
  );

  // Act objectives count what the Player does to animals.
  useEffect(
    () =>
      bridge.on("world:act", ({ act, animal }) => {
        for (const q of quests) {
          if (questStatus(q.id) !== "accepted" || !actCounts(q.objective, act, animal)) continue;
          const o = q.objective;
          if (o.kind !== "act") continue;
          void addProgress(q.id, act, animal).then((count) => {
            if (count === null) return;
            if (count < o.count) {
              toast(`${q.title}: ${count}/${o.count}`, "blue", "🐾");
              return;
            }
            void handIn(bridge, q, { count }).then((r) => {
              if (r.ok) toast(`${q.title}: ho gaya! +₹${r.reward}`, "green", "✅");
            });
          });
        }
      }),
    [bridge],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!open) return null;
  const { quest, view } = open;
  const go = (next: View) => setOpen({ quest, view: next });

  async function accept() {
    setBusy(true);
    try {
      const r = await acceptQuest(quest.id);
      if (!r.ok) {
        go({ at: "failed", text: ERRORS[r.error] ?? "Kuch gadbad ho gayi, phir try karo." });
        return;
      }
      await refreshQuests();
      bridge.emit("quests:changed", undefined);
      const o = quest.objective;
      go(
        o.kind === "minigame"
          ? { at: "play", attempt: 0 }
          : o.kind === "choice"
            ? { at: "choice", reply: null }
            : { at: "brief" },
      );
    } finally {
      setBusy(false);
    }
  }

  async function submit(proof: QuestProof, failText: string) {
    setBusy(true);
    try {
      const r = await handIn(bridge, quest, proof);
      if (r.ok) go({ at: "result", reward: r.reward, line: r.line ?? quest.reward.line ?? null });
      else go({ at: "failed", text: ERRORS[r.error] ?? failText });
    } finally {
      setBusy(false);
    }
  }

  const o = quest.objective;
  const wide = view.at === "play";
  const gameProps = (attempt: number) => ({
    seed: `${quest.id}-${questState().day}-${attempt}`,
    quit: close,
    finish: (score: number) => {
      if (o.kind === "minigame" && score >= o.pass) void submit({ score }, "Score nahi gaya, phir try karo.");
      else go({ at: "failed", text: "Is baar nahi hua. Phir try karoge?" });
    },
  });

  return (
    <div class={wide ? "quest-panel quest-panel-wide" : "quest-panel"} role="dialog" aria-label={quest.title}>
      <div class="quest-head">
        <span class="quest-name">{quest.giver.name}</span>
        <span class="quest-title">{quest.title}</span>
        <button type="button" class="quest-x" aria-label="Band karo" onClick={close}>
          ×
        </button>
      </div>

      {view.at === "offer" && (
        <>
          {quest.offer.map((l) => (
            <p key={l} class="quest-line">
              {l}
            </p>
          ))}
          <p class="quest-reward">Inaam: ₹{quest.reward.money}</p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" disabled={busy} onClick={() => void accept()}>
              Haan, kar dunga
            </button>
            <button type="button" class="qg-btn" onClick={close}>
              Abhi nahi
            </button>
          </div>
        </>
      )}

      {view.at === "brief" && (
        <>
          <p class="quest-line">{o.kind === "visit" || o.kind === "act" ? o.todo : ""}</p>
          <p class="quest-hint">Kaam Chalu app mein dekh sakte ho.</p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={close} ref={focusOnMount}>
              Theek hai
            </button>
          </div>
        </>
      )}

      {view.at === "progress" && (
        <>
          <p class="quest-line">{o.kind === "visit" || o.kind === "act" ? o.todo : ""}</p>
          {o.kind === "act" && (
            <p class="quest-hint">
              Abhi tak: {Math.min(o.count, questState().progress[quest.id] ?? 0)}/{o.count}
            </p>
          )}
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={close} ref={focusOnMount}>
              Theek hai
            </button>
          </div>
        </>
      )}

      {view.at === "done" && (
        <>
          <p class="quest-line">{quest.reward.line ?? "Kaam ho gaya. Kal phir milte hain."}</p>
          <p class="quest-hint">Aaj ka kaam khatam. Kal phir aana.</p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={close} ref={focusOnMount}>
              Theek hai
            </button>
          </div>
        </>
      )}

      {view.at === "choice" && o.kind === "choice" && (
        <>
          <p class="quest-line">{o.prompt}</p>
          {view.reply && (
            <p class={view.reply.correct ? "quest-reply quest-reply-ok" : "quest-reply"}>{view.reply.text}</p>
          )}
          <div class="quest-choices">
            {o.options.map((opt, i) => (
              <button
                type="button"
                key={opt.text}
                class="qg-btn"
                disabled={busy}
                onClick={() => {
                  if (!opt.correct) go({ at: "choice", reply: { text: opt.reply, correct: false } });
                  else void submit({ choice: i }, "Jawab nahi gaya, phir try karo.");
                }}
              >
                {opt.text}
              </button>
            ))}
          </div>
        </>
      )}

      {view.at === "play" && o.kind === "minigame" && (
        <>
          {o.game === "traffic-jam" && <TrafficJam {...gameProps(view.attempt)} pass={o.pass} />}
          {o.game === "chai-rush" && <ChaiRush {...gameProps(view.attempt)} pass={o.pass} />}
          {o.game === "wifi-fix" && <WifiFix {...gameProps(view.attempt)} pass={o.pass} />}
          {o.game === "kite-patang" && <KitePatang {...gameProps(view.attempt)} pass={o.pass} />}
          <div class="quest-actions">
            <button type="button" class="qg-btn" onClick={close}>
              Chhodo, baad mein
            </button>
          </div>
        </>
      )}

      {view.at === "result" && (
        <>
          {o.kind === "choice" && <p class="quest-reply quest-reply-ok">{o.options.find((x) => x.correct)?.reply}</p>}
          <p class="quest-line">{view.line ?? "Shukriya!"}</p>
          <p class="quest-reward">+₹{view.reward} mil gaye</p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={close} ref={focusOnMount}>
              Mast
            </button>
          </div>
        </>
      )}

      {view.at === "failed" && (
        <>
          <p class="quest-line">{view.text}</p>
          <div class="quest-actions">
            {questStatus(quest.id) === "accepted" && (o.kind === "minigame" || o.kind === "choice") && (
              <button
                type="button"
                class="qg-btn qg-btn-go"
                onClick={() =>
                  go(
                    o.kind === "minigame"
                      ? { at: "play", attempt: Date.now() % 100000 }
                      : { at: "choice", reply: null },
                  )
                }
              >
                Phir se
              </button>
            )}
            <button type="button" class="qg-btn" onClick={close}>
              Baad mein
            </button>
          </div>
        </>
      )}
    </div>
  );
}
