import { useState } from "preact/hooks";
import { type Friend, friendById } from "../../../shared/social/friends";
import type { Outing } from "../../net/social";
import { emblemStyle, speakerLabel } from "./outing";

/**
 * A weekend outing, played: the scene a line at a time, then the bill split UPI-style and what the
 * day gave (mood, Friendship). Closing it ends the meeting.
 */
export function OutingScene({ outing, friendId, onClose }: { outing: Outing; friendId: string; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const friend = friendById(friendId) as Friend;
  const lines = outing.scene;
  const line = lines[step];
  const emblem = outing.bill.emblem ? emblemStyle(outing.bill.emblem, 2) : null;

  return (
    <div class="quest-panel outing" role="dialog" aria-label={`${friend.name} ke saath`}>
      <div class="quest-head">
        <span class="quest-name">
          {friend.avatar} {friend.name}
        </span>
        <span class="quest-title">{outing.bill.at}</span>
        <button type="button" class="quest-x" aria-label="Band karo" onClick={onClose}>
          ×
        </button>
      </div>
      {line ? (
        <>
          {speakerLabel(line.who, friend.name) && (
            <span class={`outing-who outing-who-${line.who}`}>{speakerLabel(line.who, friend.name)}</span>
          )}
          <p class={line.who === "place" ? "quest-line outing-place" : "quest-line"}>{line.text}</p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={() => setStep(step + 1)}>
              {step + 1 < lines.length ? "Aage ▸" : "Bill aaya ▸"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div class="outing-bill">
            <div class="outing-bill-head">
              {emblem && <span class="outing-emblem" style={emblem} aria-hidden="true" />}
              <strong>{outing.bill.at}</strong>
            </div>
            <ul>
              {outing.bill.items.map((i) => (
                <li key={i.label}>
                  <span>{i.label}</span>
                  <span>₹{i.price}</span>
                </li>
              ))}
              <li class="outing-total">
                <span>Total</span>
                <span>₹{outing.bill.total}</span>
              </li>
            </ul>
            <p class="outing-upi">
              {friend.name} ne pay kiya. Aadha-aadha: <b>₹{outing.bill.share}</b> UPI se bheja ✓
            </p>
          </div>
          <p class="quest-reward">
            Mood +{outing.mood.delta} 😄 · {friend.name} se dosti +{outing.points} 🤝
          </p>
          <div class="quest-actions">
            <button type="button" class="qg-btn qg-btn-go" onClick={onClose}>
              Kya din tha!
            </button>
          </div>
        </>
      )}
    </div>
  );
}
