import { useEffect, useState } from "preact/hooks";
import {
  type FamilyCall as Call,
  FREE_REPLY_ID,
  FREE_REPLY_MAX,
  familyCallLine,
  familyCallReplies,
  ringingAt,
} from "../../../shared/economy/family";
import type { Bridge } from "../../bridge";
import { act, errorText, useEconomy } from "../../economy-state";
import { toast } from "../../toasts";
import "./Economy.css";

/**
 * Mummy or Papa calling: the phone rings some evenings (worked out on the client from the same
 * seeded schedule as the server). Pick up for a warm chat and a little mood, or decline: they
 * understand.
 */
export function FamilyCall({ bridge, playerId }: { bridge: Bridge; playerId: string }) {
  const [call, setCall] = useState<Call | null>(null);
  const [picked, setPicked] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  // The server remembers the last call answered or declined, so a reload does not ring it again.
  const economy = useEconomy();
  const answered = economy?.family.lastCallId ?? null;
  // A visit being planned, or someone special: the family's news changes what they say.
  const news = economy?.family.news ?? null;

  useEffect(() => {
    const tick = () => setCall(ringingAt(playerId, Date.now()));
    tick();
    const id = setInterval(tick, 5_000);
    return () => clearInterval(id);
  }, [playerId]);

  if (!call || done === call.id || answered === call.id) return null;

  async function reply(id: string, text?: string) {
    if (!call) return;
    const r = await act("/family/answer", text ? { reply: id, text } : { reply: id });
    setDone(call.id);
    setPicked(false);
    if (!r.ok) {
      if (r.error !== "already_answered") toast(errorText(r.error), "pink", "📞");
      return;
    }
    bridge.emit("life:changed", undefined);
    toast(`${call.caller}: "Achha beta, khush raho." Mood up ❤️`, "green", "📞");
  }

  async function decline() {
    if (!call) return;
    setDone(call.id);
    await act("/family/decline");
    toast(`${call.caller}: "Busy hoge. Koi baat nahi."`, "blue", "📞");
  }

  return (
    <div class="ec-call" role="dialog" aria-label={`${call.caller} calling`}>
      <div class="ec-call-head">
        <span class="ec-call-avatar">{call.caller === "Mummy" ? "👩" : "👨"}</span>
        <span class="ec-call-who">
          <strong>{call.caller}</strong>
          <small>{picked ? "On call" : "calling…"}</small>
        </span>
      </div>
      {picked ? (
        <>
          <p class="ec-call-line">"{familyCallLine(call, news)}"</p>
          {familyCallReplies(call, news).map((r) => (
            <button key={r.id} type="button" class="ec-ghost" onClick={() => void reply(r.id)}>
              {r.text}
            </button>
          ))}
          <form
            class="ec-form"
            onSubmit={(e) => {
              e.preventDefault();
              const text = typed.trim();
              if (text) void reply(FREE_REPLY_ID, text);
            }}
          >
            <input
              class="ec-call-type"
              type="text"
              placeholder="Apne shabdon mein bolo…"
              maxLength={FREE_REPLY_MAX}
              value={typed}
              onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
              aria-label="Type your own reply"
            />
            <button type="submit" class="ec-pick" disabled={!typed.trim()}>
              Bolo
            </button>
          </form>
        </>
      ) : (
        <div class="ec-form">
          <button type="button" class="ec-pick" onClick={() => setPicked(true)}>
            Pick up
          </button>
          <button type="button" class="ec-decline" onClick={() => void decline()}>
            Decline
          </button>
        </div>
      )}
    </div>
  );
}
