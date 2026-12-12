import { useEffect, useState } from "preact/hooks";
import type { StampView } from "../../../shared/passport/stamps";
import { fetchPassport, type PassportState } from "../../net/passport";
import { toast } from "../../toasts";
import { stampDate, stampTilt, TILESET_URL, tileStyle } from "../passport/art";
import { canvasToPng, cardFileName, drawShareCard, shareOrDownload } from "../passport/share-card";
import "./PassportApp.css";

function Stamp({ s }: { s: StampView }) {
  const earned = s.earnedAt !== null;
  return (
    <li class="pp-stamp" data-earned={earned} title={earned ? s.name : s.todo}>
      <span
        class="pp-art"
        style={{
          ...tileStyle(s.art, 3),
          backgroundImage: `url(${TILESET_URL})`,
          transform: earned ? `rotate(${stampTilt(s.id)}deg)` : undefined,
        }}
      />
      <b>{earned ? s.name : "???"}</b>
      <small>
        {s.earnedAt !== null ? stampDate(s.earnedAt) : s.need > 1 ? `${s.todo} (${s.have}/${s.need})` : s.todo}
      </small>
    </li>
  );
}

/** Passport: the Delhi Passport book of stamps, and "My Dilli Life" card to share. */
export function PassportApp() {
  const [state, setState] = useState<PassportState | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchPassport().then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, []);

  if (state === undefined) return <p class="phone-soon">Passport khul raha hai...</p>;
  if (state === null) return <p class="phone-soon">Could not load Passport. Try again.</p>;

  const share = async () => {
    setBusy(true);
    try {
      const png = await canvasToPng(await drawShareCard(state.card));
      if (!png) return toast("Card nahi ban paya, dobara try karo.", "pink");
      const how = await shareOrDownload(png, cardFileName(state.card));
      if (how === "downloaded") toast("Card download ho gaya!", "green", "🛂");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="ph pp">
      <button type="button" class="pp-card-btn" disabled={busy} onClick={share}>
        {busy ? "Bana rahe hain..." : "My Dilli Life card"}
      </button>
      {state.pages.map((page) => (
        <section key={page.id} class="ph-card">
          <h3>
            {page.title} · {page.earned}/{page.stamps.length}
          </h3>
          <ul class="pp-grid">
            {page.stamps.map((s) => (
              <Stamp key={s.id} s={s} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
