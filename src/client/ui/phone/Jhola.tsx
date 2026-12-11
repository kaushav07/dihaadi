import { useState } from "preact/hooks";
import { LOW_NEED, moodOf } from "../../../shared/needs";
import type { Bridge } from "../../bridge";
import { type BagItem, eatFromBag } from "../../net/api";
import { refreshShop, setNeeds, useShop } from "../../shop-state";
import { toast } from "../../toasts";
import { phoneTime } from "./Phone";
import "./Jhola.css";

const MOODS = {
  ok: "Pet bhara, mann shaant. Productive day ahead (maybe).",
  hungry: "Bhookh lagi hai. Work goes a little worse until you eat.",
  tired: "Energy low. Chai or coffee, stat.",
  both: "Hungry and tired: the full Delhi office experience.",
} as const;

/** Bag rows grouped by item: how many are here, and how many are still on the way. */
export function groupBag(bag: readonly BagItem[], now: number) {
  const groups = new Map<string, { item: BagItem; ready: number; coming: number; nextAt: number }>();
  for (const item of bag) {
    const g = groups.get(item.itemId) ?? { item, ready: 0, coming: 0, nextAt: Number.POSITIVE_INFINITY };
    if (item.availableAt <= now) g.ready++;
    else {
      g.coming++;
      g.nextAt = Math.min(g.nextAt, item.availableAt);
    }
    groups.set(item.itemId, g);
  }
  return [...groups.values()];
}

function Meter({ icon, label, value }: { icon: string; label: string; value: number }) {
  return (
    <div class={value < LOW_NEED ? "jh-meter jh-low" : "jh-meter"}>
      <span>
        {icon} {label}
      </span>
      <span class="jh-bar">
        <span class="jh-fill" style={{ width: `${value}%` }} />
      </span>
      <strong>{value}</strong>
    </div>
  );
}

/**
 * Jhola, the Player's bag: Bhookh and Energy, and everything bought and not used yet,
 * deliveries included (on their way until they arrive). Food and drink can be eaten from here.
 */
export function Jhola({ bridge }: { bridge: Bridge }) {
  const shop = useShop();
  const [busy, setBusy] = useState<string | null>(null);
  if (!shop) return <p class="phone-soon">Opening the jhola…</p>;
  const groups = groupBag(shop.bag, shop.now);

  async function eat(item: BagItem) {
    setBusy(item.itemId);
    try {
      const result = await eatFromBag(item.itemId);
      if (!result.ok) {
        toast(
          result.error === "not_in_bag" ? "Not here yet. The rider is 'just 2 minutes away'." : result.error,
          "pink",
        );
        return;
      }
      setNeeds(result.needs);
      bridge.emit("eat:start", { emoji: result.item.emoji, minutes: result.item.minutes });
      toast(`${result.item.kind === "drink" ? "Sipped" : "Ate"} ${result.item.name}.`, "green", result.item.emoji);
      void refreshShop();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div class="jh">
      <section class="jh-needs">
        <Meter icon="🍛" label="Bhookh" value={shop.needs.bhookh} />
        <Meter icon="⚡" label="Energy" value={shop.needs.energy} />
        <p>{MOODS[moodOf(shop.needs)]}</p>
      </section>
      {groups.length === 0 ? (
        <p class="jh-empty">Jhola khaali hai. Just a crumpled bill from 2019 and one rubber band.</p>
      ) : (
        <ul class="jh-list">
          {groups.map(({ item, ready, coming, nextAt }) => (
            <li key={item.itemId} class="jh-item">
              <span class="jh-emoji" aria-hidden="true">
                {item.emoji}
              </span>
              <span class="jh-text">
                <strong>
                  {item.name}
                  {ready > 1 ? ` ×${ready}` : ""}
                </strong>
                <small>
                  {coming > 0
                    ? `${coming} on the way · ETA ${phoneTime(nextAt)}`
                    : item.kind === "goods"
                      ? "Kept safe in the jhola"
                      : "Ready"}
                </small>
              </span>
              {item.kind !== "goods" && ready > 0 && (
                <button type="button" class="jh-eat" disabled={busy !== null} onClick={() => void eat(item)}>
                  {busy === item.itemId ? "…" : item.kind === "drink" ? "Piyo" : "Khao"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
