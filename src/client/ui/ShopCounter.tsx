import { useEffect, useState } from "preact/hooks";
import { realToGame } from "../../shared/clock";
import { canHaggle, type HaggleMove } from "../../shared/haggle";
import type { ShopItem } from "../../shared/schema/shop";
import { buyLift, isEdible, type Menu, menuPreview } from "../../shared/shop";
import { dishById } from "../../shared/social/collections";
import { outlets as outletData } from "../../shared/world/outlets";
import { sfx } from "../audio";
import type { Bridge } from "../bridge";
import { refreshEconomy } from "../economy-state";
import { saleNow } from "../game/world-day";
import { burst, formatRupees } from "../juice";
import { buyItem, type HaggleBuy, type PayVia } from "../net/api";
import { refreshShop, setNeeds } from "../shop-state";
import { toast } from "../toasts";
import { beginHaggle, Haggle, type Haggling, haggleBuy, moveHaggle } from "./Haggle";
import { canPay, PayChoice, useCardAvailable } from "./PayChoice";
import "./ShopCounter.css";

/** A cup of chai (or any tea): poured with a sound. */
const CHAI = /\bchai\b|\btea\b|☕|🍵/i;

const ERRORS: Record<string, string> = {
  insufficient_funds: "Card declined. UPI declined. Even the shopkeeper's smile declined.",
  closed: "Shutter down hai. Come back when it is open.",
  no_such_shop: "This shop is not here any more (or you are not). Walk up to the counter again.",
  in_transit: "You are on the move. Buy when you get there.",
  bag_full: "Jhola full hai. Eat something or stop shopping.",
  no_card: "No Udhaar card yet. Apply in PhonePaisa.",
  over_limit: "Card limit khatam. Pay by UPI, or pay the card bill first.",
  try_again: "Card machine hung. Ek baar aur try karo.",
  not_on_menu: "'Yeh nahi milta, bhaiya.'",
  no_deal: "Sauda nahi hua. Phir se bhaav karo.",
  haggle_expired: "Din badal gaya, bhaav bhi. Phir se poocho.",
  fixed_price: "Fixed price hai, bhaiya. Sach mein.",
};

/** "+30 Bhookh, +5 Energy" */
export function gainText(item: Pick<ShopItem, "bhookh" | "energy">): string {
  const parts: string[] = [];
  if (item.bhookh) parts.push(`+${item.bhookh} Bhookh`);
  if (item.energy) parts.push(`${item.energy > 0 ? "+" : ""}${item.energy} Energy`);
  return parts.join(", ");
}

/** What eating says, by what was eaten. */
export function eatLine(item: Pick<ShopItem, "name" | "kind" | "minutes">): string {
  const verb = item.kind === "drink" ? "Sipped" : item.kind === "show" ? "Watched" : "Ate";
  return `${verb} ${item.name} (${item.minutes} min).`;
}

/** The buy button's word: eat, drink, watch, or take. */
export function buyLabel(item: Pick<ShopItem, "kind">): string {
  if (item.kind === "drink") return "Piyo";
  if (item.kind === "show") return "Dekho";
  return isEdible(item) ? "Khao" : "Lo";
}

/** The toast for a haggle won: what it saved, the running bachat and any lift. */
export function bargainText(b: { saved: number; bachat: number; mood: number }): string {
  const lift = b.mood > 0 ? ` Mood +${b.mood}.` : "";
  return `Bachat: ${formatRupees(b.saved)}! Total bazaar bachat ${formatRupees(b.bachat)}.${lift}`;
}

/** The items on one aisle of a menu, or every item for null (or a menu without aisles). */
export function aisleItems(menu: Pick<Menu, "items" | "aisles">, aisle: string | null): ShopItem[] {
  const ids = aisle === null ? null : menu.aisles?.find((a) => a.name === aisle)?.items;
  if (!ids) return menu.items;
  return ids.flatMap((id) => menu.items.find((i) => i.id === id) ?? []);
}

/**
 * The counter of whoever the Player walked up to: an Outlet's cashier, the Mother Dairy booth,
 * the chemist, a hawker. Pick something; eat it here or take it in the bag. The server checks
 * the shop is where the Player is and takes the money.
 */
export function ShopCounter({ bridge, balance }: { bridge: Bridge; balance: number }) {
  const [open, setOpen] = useState<{ menu: Menu; name: string; greeting: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [via, setVia] = useState<PayVia>("upi");
  const cardAvailable = useCardAvailable();
  const [aisle, setAisle] = useState<string | null>(null);
  const [haggling, setHaggling] = useState<Haggling | null>(null);

  useEffect(
    () =>
      bridge.on("shop:open", ({ shop, name, greeting }) => {
        // The box office has its own counter (CinemaCounter).
        if (shop.startsWith("cinema:")) return;
        // The sabziwala charges this month's mandi rate.
        const menu = menuPreview(shop, outletData, saleNow(), realToGame(Date.now()).month);
        if (!menu || menu.items.length === 0) {
          bridge.emit("dialogue:closed", undefined);
          return;
        }
        setError(null);
        setAisle(null);
        setHaggling(null);
        setOpen({ menu, name, greeting });
      }),
    [bridge],
  );

  // Escape walks away from the counter, like "Bas, kuch nahi".
  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      bridge.emit("dialogue:closed", undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, isOpen]);

  if (!open) return null;

  function close() {
    setOpen(null);
    bridge.emit("dialogue:closed", undefined);
  }

  async function buy(item: ShopItem, eat: boolean, el: HTMLElement, haggle?: HaggleBuy) {
    if (!open) return;
    setBusy(item.id);
    setError(null);
    try {
      const result = await buyItem(open.menu.shop, item.id, eat, via, haggle);
      if (!result.ok) {
        setError(ERRORS[result.error] ?? `Could not buy (${result.error}).`);
        return;
      }
      if (via === "card") void refreshEconomy();
      burst(el, 10);
      bridge.emit("life:changed", undefined);
      for (const id of result.ticked ?? []) {
        const dish = dishById(id);
        if (dish) toast(`Dilli ka Khana: ${dish.dish} ✓ (${dish.spot})`, "gold", dish.emoji);
      }
      if (result.ate) {
        if (CHAI.test(`${item.name} ${item.emoji}`)) sfx("chai");
        if (result.needs) setNeeds(result.needs);
        close();
        bridge.emit("eat:start", { emoji: item.emoji, minutes: item.minutes, show: item.kind === "show" });
        toast(`${eatLine(item)} ${gainText(item)}`, "green", item.emoji);
        if (result.moodLift) {
          toast(`Lawns pe ice cream, hawa mein gubbare. Mood +${result.moodLift}.`, "gold", "🍦");
          void refreshEconomy();
        }
      } else {
        // Something new to wear or use: a small lift, there and then.
        if (result.needs) setNeeds(result.needs);
        const lift = buyLift(item);
        toast(`${item.name} is in your Jhola.${lift ? ` Naya hai, mood fresh: +${lift} Energy.` : ""}`, "gold", "🛍️");
        if (result.bargain) {
          toast(bargainText(result.bargain), "green", "🤝");
          void refreshEconomy();
        }
        setHaggling(null);
        void refreshShop();
      }
    } finally {
      setBusy(null);
    }
  }

  const { menu } = open;
  const move = (m: HaggleMove) => setHaggling((h) => (h ? moveHaggle(h, m) : h));
  return (
    <div class="shop-counter" role="dialog" aria-label={menu.title}>
      <div class="shop-head">
        <span class="shop-title">{menu.title}</span>
        {menu.sale ? <span class="shop-sale">Festival sale −{Math.round(menu.sale * 100)}%</span> : null}
        <span class="shop-wallet">{formatRupees(balance)}</span>
      </div>
      <p class="shop-greeting">
        <strong>{open.name}:</strong> {open.greeting}
      </p>
      <PayChoice via={via} onChange={setVia} cardAvailable={cardAvailable} />
      {haggling && (
        <Haggle
          key={haggling.item.id}
          haggling={haggling}
          name={open.name}
          busy={busy !== null}
          onMove={move}
          onDeal={() => {
            const el = document.querySelector<HTMLElement>(".haggle-ask") ?? document.body;
            void buy(haggling.item, false, el, haggleBuy(haggling));
          }}
          onDone={() => setHaggling(null)}
        />
      )}
      {!haggling && menu.aisles && menu.aisles.length > 1 && (
        <div class="shop-aisles" role="tablist" aria-label="Aisles">
          {[null, ...menu.aisles.map((a) => a.name)].map((name) => (
            <button
              key={name ?? "all"}
              type="button"
              role="tab"
              aria-selected={aisle === name}
              class={aisle === name ? "shop-aisle shop-aisle-on" : "shop-aisle"}
              onClick={() => setAisle(name)}
            >
              {name ?? "Sab kuch"}
            </button>
          ))}
        </div>
      )}
      <ul class="shop-menu" hidden={haggling !== null}>
        {aisleItems(menu, aisle).map((item, i) => {
          const edible = isEdible(item);
          const haggle = canHaggle(menu.shop, item);
          // A haggled price ends somewhere under his quote; let the Player start if they could pay the going rate.
          const short = !canPay(via, item.price, balance, cardAvailable);
          return (
            <li key={item.id} class="shop-item" style={{ animationDelay: `${i * 40}ms` }}>
              <span class="shop-emoji" aria-hidden="true">
                {item.emoji}
              </span>
              <span class="shop-text">
                <strong>{item.name}</strong>
                <small>
                  {edible
                    ? gainText(item)
                    : buyLift(item)
                      ? `Goes in your Jhola · +${buyLift(item)} Energy, naya hai`
                      : "Goes in your Jhola"}
                </small>
              </span>
              <span class="shop-price" title={haggle ? "Going rate: haggle for it" : undefined}>
                {haggle ? `~${formatRupees(item.price)}` : formatRupees(item.price)}
              </span>
              <span class="shop-actions">
                {haggle ? (
                  <button
                    type="button"
                    class="shop-haggle"
                    disabled={busy !== null || short}
                    onClick={() => setHaggling(beginHaggle(menu.shop, item))}
                  >
                    Mol-bhaav
                  </button>
                ) : (
                  <button
                    type="button"
                    class="shop-buy"
                    disabled={busy !== null || short}
                    onClick={(e) => void buy(item, true, e.currentTarget)}
                  >
                    {busy === item.id ? "…" : buyLabel(item)}
                  </button>
                )}
                {edible && item.kind !== "show" && (
                  <button
                    type="button"
                    class="shop-parcel"
                    disabled={busy !== null || short}
                    title="Parcel: take it in your Jhola for later"
                    onClick={(e) => void buy(item, false, e.currentTarget)}
                  >
                    Parcel
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {error && <p class="shop-error">{error}</p>}
      <button type="button" class="shop-close" onClick={haggling ? () => setHaggling(null) : close}>
        {haggling ? "Kuch aur dikhao" : "Bas, kuch nahi"}
      </button>
    </div>
  );
}
