import { useEffect, useState } from "preact/hooks";
import { type FriendAction, friendById, LEVEL_POINTS } from "../../../shared/social/friends";
import { outingShare, planWhen } from "../../../shared/social/plans";
import { tellLine } from "../../../shared/social/story";
import type { Bridge } from "../../bridge";
import {
  acceptPlan,
  declineLoan,
  type FriendsState,
  fetchFriends,
  friendAct,
  lendLoan,
  remindLoan,
  skipPlan,
} from "../../net/social";
import { toast } from "../../toasts";
import "./Social.css";

const ACTION_LABEL: Record<FriendAction, string> = {
  chat: "Baat karo",
  chai: "Chai",
  eat: "Khaana",
  help: "Help karo",
};

const ERRORS: Record<string, string> = {
  insufficient_funds: "Paise kam hain.",
  not_here: "Woh yahan nahi hain.",
  already_today: "Aaj ho gaya. Kal phir.",
  already_this_week: "Is hafte ho gaya.",
  wrong_place: "Galat jagah! Plan wali jagah pe jao.",
  wrong_hour: "Abhi time nahi hua (ya nikal gaya).",
  not_today: "Plan aaj nahi hai.",
  plan_over: "Plan nikal gaya. Agli baar.",
  in_transit: "Raste mein ho abhi.",
  already_answered: "Iska jawab de diya hai.",
  not_offered: "Ye plan ab nahi hai.",
};

/** A friend's progress to the next level, 0 to 100. */
function levelPct(points: number, level: number): number {
  const from = LEVEL_POINTS[level] ?? 0;
  const to = LEVEL_POINTS[level + 1];
  return to === undefined ? 100 : Math.round(((points - from) / (to - from)) * 100);
}

/**
 * "Yaar": the four friends, how close you are, what you can do with whoever is around, this
 * weekend's plans and Bunty's ₹500. Every action goes through the Worker.
 */
export function Yaar({ bridge }: { bridge: Bridge }) {
  const [state, setState] = useState<FriendsState | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => void fetchFriends().then(setState);
  useEffect(load, []);

  async function run(work: () => Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }>) {
    if (busy) return;
    setBusy(true);
    const r = await work();
    setBusy(false);
    if (r.ok) {
      const line = typeof r.body.line === "string" ? r.body.line : "Ho gaya!";
      toast(r.body.levelUp ? `Level up! ${line}` : line, "green", "🤝");
      bridge.emit("life:changed", undefined);
    } else toast(ERRORS[r.error] ?? "Abhi nahi ho paaya.", "pink", "😅");
    load();
  }

  if (!state) return <p class="so-empty">Dost dhoondh rahe hain…</p>;
  const loan = state.loan;

  return (
    <div class="so">
      <section>
        <h3>Dost</h3>
        {state.friends.map((f) => {
          const friend = friendById(f.id);
          if (!friend) return null;
          return (
            <article key={f.id} class={f.here ? "so-card so-here" : "so-card"}>
              <div class="so-head">
                <span class="so-avatar" style={{ background: friend.colour }}>
                  {friend.avatar}
                </span>
                <span>
                  <strong>{friend.name}</strong> <small>{tellLine(friend.role, state.home)}</small>
                </span>
              </div>
              <small>
                {f.levelName} · {f.points} pts{f.toNext !== null ? ` · agla level ${f.toNext} pts door` : ""}
              </small>
              <div class="so-bar">
                <i style={{ width: `${levelPct(f.points, f.level)}%` }} />
              </div>
              {f.here ? (
                <div class="so-actions">
                  {f.actions.map((a) => (
                    <button
                      key={a.action}
                      type="button"
                      class="so-btn so-btn-go"
                      disabled={busy || a.error !== null}
                      title={a.error ? (ERRORS[a.error] ?? a.error) : undefined}
                      onClick={() => void run(() => friendAct(f.id, a.action))}
                    >
                      {ACTION_LABEL[a.action]}
                      {a.price > 0 ? ` ₹${a.price}` : ""}
                    </button>
                  ))}
                </div>
              ) : (
                <span>{tellLine(friend.whereHint, state.home)}</span>
              )}
            </article>
          );
        })}
      </section>

      <section>
        <h3>Weekend plans</h3>
        {state.plans.length === 0 && <p class="so-empty">Pehle dosti karo. Plans phir aayenge.</p>}
        {state.plans.map((p) => (
          <article key={p.planId} class={p.status === "done" || p.status === "skipped" ? "so-card so-done" : "so-card"}>
            <strong>
              {friendById(p.friend)?.name}: {p.placeName}
            </strong>
            <p>{p.ask}</p>
            <small>
              {planWhen(p)} · {p.placeName} · aapka hissa ~₹{outingShare(p)} (UPI)
            </small>
            {p.status === "none" && p.open && (
              <div class="so-actions">
                <button
                  type="button"
                  class="so-btn so-btn-go"
                  disabled={busy}
                  onClick={() => void run(() => acceptPlan(p.planId))}
                >
                  Haan, chalte hain!
                </button>
                <button type="button" class="so-btn" disabled={busy} onClick={() => void run(() => skipPlan(p.planId))}>
                  Is baar nahi
                </button>
              </div>
            )}
            {p.status === "accepted" && (
              <>
                <small>
                  Pakka! Waqt pe {p.placeName} pahuncho, {friendById(p.friend)?.name} wahin milenge. Unse baat karo.
                </small>
                {p.open && (
                  <div class="so-actions">
                    <button
                      type="button"
                      class="so-btn"
                      disabled={busy}
                      onClick={() => void run(() => skipPlan(p.planId))}
                    >
                      Cancel karna padega
                    </button>
                  </div>
                )}
              </>
            )}
            {p.status === "skipped" && <small>Is baar skip kiya.</small>}
            {p.status === "done" && <small>✓ Plan pura hua</small>}
          </article>
        ))}
      </section>

      {(loan.offered || loan.status) && (
        <section>
          <h3>Udhaar</h3>
          <article class={loan.status === "returned" ? "so-card so-done" : "so-card"}>
            <strong>Bunty ke ₹{loan.amount || 500}</strong>
            {loan.offered && (
              <span>Bunty: "Bhai ₹500 de de, Monday ko pakka lauta dunga." (Monday kabhi nahi aata.)</span>
            )}
            {loan.offered && (
              <div class="so-actions">
                <button type="button" class="so-btn so-btn-go" disabled={busy} onClick={() => void run(lendLoan)}>
                  De do ₹500
                </button>
                <button type="button" class="so-btn" disabled={busy} onClick={() => void run(declineLoan)}>
                  Mana karo
                </button>
              </div>
            )}
            {loan.status === "lent" && (
              <>
                <span>Reminders: {loan.reminders ?? 0}. Bunty "Monday" bol raha hai.</span>
                <div class="so-actions">
                  <button type="button" class="so-btn so-btn-go" disabled={busy} onClick={() => void run(remindLoan)}>
                    Yaad dilao
                  </button>
                </div>
              </>
            )}
            {loan.status === "returned" && <span>✓ Wapas mil gaye. Soan papdi bonus.</span>}
            {loan.status === "declined" && <span>Mana kar diya. Bunty ab bhi charger nahi lauta raha.</span>}
          </article>
        </section>
      )}
    </div>
  );
}
