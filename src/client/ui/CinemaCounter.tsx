import { useEffect, useState } from "preact/hooks";
import {
  AISLE_AFTER,
  SEAT_CLASS_NAME,
  SEAT_POLL_MS,
  SEAT_ROWS,
  SEATS_PER_ROW,
  type ShowView,
  seatClass,
  showClock,
  showWhen,
} from "../../shared/cinema";
import type { Bridge } from "../bridge";
import { refreshEconomy } from "../economy-state";
import { burst, formatRupees } from "../juice";
import { buyTicket, type CinemaListing, fetchCinema, type PayVia } from "../net/api";
import { toast } from "../toasts";
import { canPay, PayChoice, useCardAvailable } from "./PayChoice";
import "./ShopCounter.css";
import "./CinemaCounter.css";

const ERRORS: Record<string, string> = {
  insufficient_funds: "Card declined. Box office uncle ne 'next' bol diya.",
  no_card: "No Udhaar card yet. Apply in PhonePaisa.",
  over_limit: "Card limit khatam. 'UPI kar do, sir.'",
  try_again: "Card machine says 'processing'. Try again.",
  seat_taken: "Yeh seat abhi abhi kisi ne le li. Doosri chuno.",
  show_closed: "Is show ki booking band ho gayi. Agla dekho.",
  not_here: "Box office yahan hai, aap kahin aur. Mall mein aao pehle.",
  in_transit: "Raste mein ho. Pahunch ke lo.",
  no_cinema: "Cinema band hai.",
};

/** The shop id the box office hands to the UI: `cinema:<mall id>`. */
export const CINEMA_PREFIX = "cinema:";

/** The price of a seat at a show, by its class. */
export function seatPrice(show: ShowView, seat: string): number {
  return show.prices[seatClass(seat)];
}

/** The picked seat, or null if someone else has bought it (or its show is gone) since. */
export function keepPick(listing: Pick<CinemaListing, "shows">, showId: string | null, seat: string | null) {
  if (!showId || !seat) return seat;
  const show = listing.shows.find((s) => s.id === showId);
  return show && !show.taken.includes(seat) ? seat : null;
}

/**
 * The box office: today's shows on the World Clock with the film (original parodies only),
 * then a seat map (taken seats greyed, Classic at the front, Recliners at the back) and the
 * price. The server checks the Player is at the mall, the seat free, and takes the money.
 */
export function CinemaCounter({ bridge, balance }: { bridge: Bridge; balance: number }) {
  const [mallId, setMallId] = useState<string | null>(null);
  const [greeting, setGreeting] = useState("");
  const [listing, setListing] = useState<CinemaListing | null>(null);
  const [showId, setShowId] = useState<string | null>(null);
  const [seat, setSeat] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [via, setVia] = useState<PayVia>("upi");
  const cardAvailable = useCardAvailable();

  useEffect(
    () =>
      bridge.on("shop:open", ({ shop, greeting }) => {
        if (!shop.startsWith(CINEMA_PREFIX)) return;
        const id = shop.slice(CINEMA_PREFIX.length);
        setMallId(id);
        setGreeting(greeting);
        setListing(null);
        setShowId(null);
        setSeat(null);
        setError(null);
        void fetchCinema(id).then((l) => {
          if (l) setListing(l);
          else setError("Box office ka system down hai. 'Sir, 5 minute.'");
        });
      }),
    [bridge],
  );

  // While the counter is open, the seat map follows other Players' bookings every few seconds.
  const live = { showId, seat };
  useEffect(() => {
    if (!mallId) return;
    let stopped = false;
    const id = setInterval(() => {
      if (document.hidden) return;
      void fetchCinema(mallId).then((l) => {
        if (stopped || !l) return;
        setListing(l);
        const kept = keepPick(l, live.showId, live.seat);
        if (kept !== live.seat) {
          setSeat(kept);
          setError(ERRORS.seat_taken ?? null);
        }
      });
    }, SEAT_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, [mallId, showId, seat]);

  // Escape walks away from the box office, like the shop counter.
  useEffect(() => {
    if (!mallId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMallId(null);
      bridge.emit("dialogue:closed", undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bridge, mallId]);

  if (!mallId) return null;

  function close() {
    setMallId(null);
    bridge.emit("dialogue:closed", undefined);
  }

  const show = listing?.shows.find((s) => s.id === showId) ?? null;

  async function buy(el: HTMLElement) {
    if (!mallId || !show || !seat) return;
    setBusy(true);
    setError(null);
    try {
      const result = await buyTicket(mallId, show.id, seat, via);
      if (!result.ok) {
        setError(ERRORS[result.error] ?? `Could not book (${result.error}).`);
        if (result.error === "seat_taken") void fetchCinema(mallId).then((l) => l && setListing(l));
        return;
      }
      burst(el, 12);
      if (via === "card") void refreshEconomy();
      bridge.emit("life:changed", undefined);
      toast(
        `${show.movie.title}, ${showClock(show.startsAt)}, Audi ${show.audi}, Seat ${seat}. Audi ${showClock(show.doorsAt)} pe khulega.`,
        "gold",
        "🎟️",
      );
      close();
    } finally {
      setBusy(false);
    }
  }

  const held = (listing?.tickets ?? []).filter((t) => !t.watched);
  return (
    <div class="shop-counter cinema-counter" role="dialog" aria-label="Box office">
      <div class="shop-head">
        <span class="shop-title">{listing ? `${listing.mall.chain} Box Office` : "Box Office"}</span>
        <span class="shop-wallet">{formatRupees(balance)}</span>
      </div>
      <p class="shop-greeting">
        <strong>Box office:</strong> {greeting || "Kaunsa show, sir?"}
      </p>
      {held.length > 0 && (
        <p class="cinema-held">
          Your tickets:{" "}
          {held.map((t) => {
            const s = listing?.shows.find((x) => x.id === t.showId);
            return (
              <span key={t.id} class="cinema-ticket">
                🎟️ {s ? `${s.movie.title} ${showClock(s.startsAt)}` : t.showId} · {t.seat}
              </span>
            );
          })}
        </p>
      )}
      {!listing && !error && <p class="cinema-loading">Showtimes aa rahe hain…</p>}
      {listing && !show && (
        <ul class="shop-menu cinema-shows">
          {listing.shows.length === 0 && <li class="cinema-loading">Aaj ke saare shows khatam. Kal aana.</li>}
          {listing.shows.map((s, i) => (
            <li key={s.id} class="shop-item" style={{ animationDelay: `${i * 40}ms` }}>
              <span class="cinema-time">{showWhen(s.startsAt, listing.now)}</span>
              <span class="shop-text">
                <strong>
                  {s.movie.title} <small>({s.movie.rating})</small>
                </strong>
                <small>
                  {s.movie.genre} · {s.movie.tagline}
                </small>
              </span>
              <span class="shop-price">
                {formatRupees(s.prices.classic)}–{formatRupees(s.prices.recliner)}
              </span>
              <span class="shop-actions">
                <button type="button" class="shop-buy" onClick={() => setShowId(s.id)}>
                  Seats
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {show && (
        <div class="cinema-seats">
          <p class="cinema-film">
            <strong>{show.movie.title}</strong> · {showClock(show.startsAt)}–{showClock(show.endsAt)} · Audi {show.audi}
          </p>
          <div class="cinema-screen">SCREEN THIS WAY</div>
          <fieldset class="cinema-grid" aria-label="Seats">
            {SEAT_ROWS.map((row) => (
              <div key={row} class={`cinema-row cinema-${seatClass(`${row}1`)}`}>
                <span class="cinema-rowname">{row}</span>
                {Array.from({ length: SEATS_PER_ROW }, (_, k) => {
                  const id = `${row}${k + 1}`;
                  const taken = show.taken.includes(id);
                  return (
                    <button
                      type="button"
                      key={id}
                      class={`cinema-seat${taken ? " taken" : ""}${seat === id ? " picked" : ""}${k + 1 === AISLE_AFTER ? " aisle" : ""}`}
                      disabled={taken || busy}
                      aria-label={`${id} ${taken ? "sold" : formatRupees(seatPrice(show, id))}`}
                      title={`${id} · ${SEAT_CLASS_NAME[seatClass(id)]} · ${formatRupees(seatPrice(show, id))}`}
                      onClick={() => setSeat(id)}
                    />
                  );
                })}
              </div>
            ))}
          </fieldset>
          <p class="cinema-legend">
            {(["classic", "prime", "recliner"] as const).map((tier) => (
              <span key={tier}>
                <i class={`cinema-swatch cinema-swatch-${tier}`} aria-hidden="true" />
                {SEAT_CLASS_NAME[tier]} {formatRupees(show.prices[tier])}
              </span>
            ))}
            <span>
              <i class="cinema-swatch cinema-swatch-taken" aria-hidden="true" />
              Sold
            </span>
            <span>
              <i class="cinema-swatch cinema-swatch-picked" aria-hidden="true" />
              Yours
            </span>
          </p>
          <div class="cinema-actions">
            <button type="button" class="shop-parcel" onClick={() => (setShowId(null), setSeat(null))}>
              ‹ Shows
            </button>
            <button
              type="button"
              class="shop-buy"
              disabled={!seat || busy || (seat !== null && !canPay(via, seatPrice(show, seat), balance, cardAvailable))}
              onClick={(e) => void buy(e.currentTarget)}
            >
              {busy ? "…" : seat ? `Book ${seat} · ${formatRupees(seatPrice(show, seat))}` : "Seat chuno"}
            </button>
          </div>
        </div>
      )}
      <PayChoice via={via} onChange={setVia} cardAvailable={cardAvailable} />
      {error && <p class="shop-error">{error}</p>}
      <button type="button" class="shop-close" onClick={close}>
        Baad mein
      </button>
    </div>
  );
}
