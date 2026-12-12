import { useEffect, useRef, useState } from "preact/hooks";
import { DHOL_BEAT_MS, DHOL_BEATS } from "../../../shared/social/weddings";
import { placeFromKey } from "../../../shared/travel";
import { sfx } from "../../audio";
import type { Bridge } from "../../bridge";
import { act, errorText } from "../../economy-state";
import { placeName } from "../../game/places";
import { formatRupees } from "../../juice";
import { fetchRishte, type RishteView } from "../../net/rishte";
import { toast } from "../../toasts";
import "./Economy.css";
import "./Rishte.css";

/** Rishte's own words for the server's refusals; anything else falls back to the economy's. */
const RISHTE_ERRORS: Record<string, string> = {
  not_opted_in: "Pehle 'Haan, milwao' dabao. Koi zabardasti nahi.",
  already_seeing: "Ek time pe ek. Dilli mein itna time kisi ke paas nahi.",
  needs_friend: "Pehle us dost se thodi aur dosti (Dost level) karo.",
  needs_job: "Office mein milne ke liye pehle office chahiye. Naukri pakdo.",
  needs_outing: "Pehle kisi dost ke saath weekend outing pe jao (Yaar app).",
  no_one: "Abhi koi nahi hai. Theek hai, khud se bhi pyaar karo.",
  chatted_today: "Aaj ki baat ho gayi. Kal phir. Zyada message = desperate.",
  dated_today: "Ek din mein ek date. Thoda mystery rehne do.",
  wrong_place: "Galat jagah. Maaps kholo aur wahan pahuncho.",
  wrong_hour: "Abhi ka time nahi hai. Ghadi dekho.",
  in_transit: "Pehle pahunch toh jao.",
  not_yet: "Abhi jaldi hai. Thodi aur dates, thoda aur pyaar.",
  not_invited: "Ye invite ab tumhare paas nahi hai.",
  not_going: "Pehle RSVP: 'Haan, aaunga'.",
  already_dressed: "Outfit ready hai.",
  already_packed: "Lifafa pack ho gaya.",
  no_wedding_wear: "Bag mein shaadi wale kapde nahi. Bazaar (Lehenga Wale) se lo ya kiraye pe.",
  not_tonight: "Shaadi aaj raat nahi hai.",
  wedding_over: "Shaadi ho gayi. Agli baar.",
  already_attended: "Ho aaye. Pair abhi bhi dukh rahe hain.",
  nothing_owed: "Sab theek hai.",
  no_visit: "Abhi koi visit nahi.",
  visit_over: "Mummy-Papa ghar laut gaye.",
  already_clean: "Kamra chamak raha hai.",
  not_home: "Kamra saaf karne ke liye ghar pe hona padega.",
  not_today: "Aaj nahi. Family call mein jo date boli thi, us din.",
  already_picked_up: "Le aaye already.",
  not_picked_up: "Pehle station se le aao.",
  already_seen: "Ye dekh liya. Papa abhi bhi uski baat kar rahe hain.",
  already_ate: "Khaana ho gaya. Mummy ab 'ghar ka khaana' ki baat karengi.",
  too_soon: "Abhi toh aaye hain! Kal tak rukenge.",
};

export function rishteError(code: string): string {
  return RISHTE_ERRORS[code] ?? errorText(code);
}

/** "Khan Market or Jor Bagh" for a list of place keys; a mall multiplex for the movie date. */
export function placesText(places: readonly string[] | "mall", homeAreaId: string | null): string {
  if (places === "mall") return "any mall with a multiplex";
  const names = places.map((k) => {
    const p = placeFromKey(k);
    return p ? placeName(p, homeAreaId) : k;
  });
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : (names[0] ?? "");
}

const hours = (h: { from: number; to: number }) =>
  `${String(h.from % 24).padStart(2, "0")}:00-${String(h.to % 24).padStart(2, "0")}:00`;

type Tab = "dil" | "shaadi" | "ghar";

/**
 * Rishte: dating (opt-in, PG, sweet and a bit awkward), this season's wedding invites, and
 * Mummy-Papa's visit. Everything is checked by the server; this only shows it and asks.
 */
export function Rishte({ bridge, homeAreaId }: { bridge: Bridge; homeAreaId: string }) {
  const [view, setView] = useState<RishteView | null>(null);
  const [tab, setTab] = useState<Tab>("dil");
  const [story, setStory] = useState<string[] | null>(null);

  const load = async () => setView(await fetchRishte());
  useEffect(() => {
    // Opening the app settles any friend's wedding missed since last time (a little Friendship).
    void act("/rishte/wedding/settle").then((r) => {
      if (r.ok) {
        const missed = (r.view.missed as { from: string }[] | undefined) ?? [];
        for (const m of missed) toast(`${m.from}: "Tum aaye nahi... koi na." (Friendship thodi kam)`, "pink", "💌");
      }
      return load();
    });
  }, []);

  async function run(path: string, body: unknown = {}): Promise<Record<string, unknown> | null> {
    const r = await act(path, body);
    if (!r.ok) {
      toast(rishteError(r.error), "pink", "💗");
      return null;
    }
    bridge.emit("life:changed", undefined);
    await load();
    return r.view;
  }

  if (!view) return <p class="ec-muted">Loading rishte…</p>;
  return (
    <div class="ec rs">
      <div class="ec-tabs" role="tablist">
        {(
          [
            ["dil", "💗 Dil"],
            ["shaadi", `💌 Shaadi${view.weddings.length ? ` (${view.weddings.length})` : ""}`],
            ["ghar", `🏠 Mummy-Papa${view.visit ? " •" : ""}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            class={tab === id ? "on" : ""}
            onClick={() => {
              setTab(id);
              setStory(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {story && (
        <section class="ec-card rs-story" aria-live="polite">
          {story.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          <button type="button" class="ec-ghost" onClick={() => setStory(null)}>
            Theek hai
          </button>
        </section>
      )}
      {tab === "dil" && <Dil view={view} run={run} tell={setStory} homeAreaId={homeAreaId} />}
      {tab === "shaadi" && <Shaadi view={view} run={run} tell={setStory} homeAreaId={homeAreaId} />}
      {tab === "ghar" && <MummyPapa view={view} run={run} tell={setStory} homeAreaId={homeAreaId} />}
    </div>
  );
}

type PaneProps = {
  view: RishteView;
  run: (path: string, body?: unknown) => Promise<Record<string, unknown> | null>;
  tell: (lines: string[]) => void;
  homeAreaId: string;
};

function Dil({ view, run, tell, homeAreaId }: PaneProps) {
  const d = view.dating;
  const [dating, setDating] = useState<string | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);

  if (!d.optIn) {
    return (
      <section class="ec-card">
        <h3>Koi milwaaye?</h3>
        <p>
          Dost, office ya weekend outing: kahin koi achha lage toh. Sab wholesome, sab dheere. Kabhi bhi band kar sakte
          ho.
        </p>
        <button type="button" onClick={() => void run("/rishte/dating/opt-in", { on: true })}>
          Haan, milwao
        </button>
      </section>
    );
  }

  if (!d.match) {
    return (
      <section class="ec-card">
        <h3>Kisse milna hai?</h3>
        <ul class="ec-list rs-list">
          {d.matches.map((m) => (
            <li key={m.id} class="ec-row">
              <span class="rs-emoji" aria-hidden="true">
                {m.emoji}
              </span>
              <span class="ec-grow">
                <strong>{m.name}</strong>
                <small>{m.about}</small>
                {m.blocker && <small class="ec-warn">{rishteError(m.blocker)}</small>}
              </span>
              <button
                type="button"
                disabled={m.blocker !== null}
                onClick={async () => {
                  const r = await run("/rishte/dating/meet", { matchId: m.id });
                  if (r) tell([`${m.name}: "${m.hello}"`]);
                }}
              >
                Hi bolo
              </button>
            </li>
          ))}
        </ul>
        <button type="button" class="ec-ghost" onClick={() => void run("/rishte/dating/opt-in", { on: false })}>
          Abhi nahi (opt out)
        </button>
      </section>
    );
  }

  const m = d.match;
  const spot = d.spots.find((s) => s.id === dating);

  async function goOnDate(bill: "split" | "treat") {
    if (!spot) return;
    const r = await run("/rishte/dating/date", { spotId: spot.id, answers, bill });
    setDating(null);
    setAnswers([]);
    if (!r) return;
    const date = r.date as {
      scene: string;
      film: string | null;
      replies: string[];
      bill: { total: number; paid: number; how: string };
      affection: number;
    };
    tell([
      date.scene,
      ...(date.film ? [`Film: ${date.film}`] : []),
      ...date.replies,
      date.bill.how === "treat"
        ? `Bill ${formatRupees(date.bill.total)}: tumne de diya. "Agli baar meri baari!"`
        : `Bill ${formatRupees(date.bill.total)}: aadha-aadha, ${formatRupees(date.bill.paid)} UPI kiya.`,
      `Affection +${date.affection} 💗`,
    ]);
  }

  return (
    <>
      <section class="ec-card rs-match">
        <div class="ec-row">
          <span class="rs-emoji" aria-hidden="true">
            {m.emoji}
          </span>
          <span class="ec-grow">
            <strong>{m.name}</strong>
            <small>
              {d.status === "official" ? "Official 💞" : d.status === "dating" ? "Dating" : "Baatein chal rahi hain"}
            </small>
          </span>
        </div>
        <div
          class="rs-meter"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={d.affection}
          aria-label="Affection"
        >
          <span style={{ width: `${d.affection}%` }} />
        </div>
        <small>
          {d.label} · {d.dates} date{d.dates === 1 ? "" : "s"}
        </small>
        {d.canOfficial && (
          <button
            type="button"
            onClick={async () => {
              const r = await run("/rishte/dating/official");
              if (r) tell([`Tumne pucha. ${m.name} ne has ke kaha: "Itni der kyun lagayi?" Ab official 💞`]);
            }}
          >
            Official karein? 💍
          </button>
        )}
      </section>

      {d.chat && (
        <section class="ec-card">
          <h3>💬 {m.name}</h3>
          <p class="rs-bubble">{d.chat.line}</p>
          {d.chattedToday ? (
            <p class="ec-muted">Aaj ki baat ho gayi. Kal phir.</p>
          ) : (
            d.chat.replies.map((text, i) => (
              <button
                key={i}
                type="button"
                class="ec-ghost rs-reply"
                onClick={async () => {
                  const r = await run("/rishte/dating/chat", { reply: i });
                  const chat = r?.chat as { back: string } | undefined;
                  if (chat) tell([`You: ${text}`, `${m.name}: ${chat.back}`]);
                }}
              >
                {text}
              </button>
            ))
          )}
        </section>
      )}

      {spot ? (
        <section class="ec-card">
          <h3>{spot.name}</h3>
          {answers.length < spot.awkward.length ? (
            (() => {
              const moment = spot.awkward[answers.length];
              if (!moment) return null;
              return (
                <>
                  <p>{moment.line}</p>
                  {moment.choices.map((c, i) => (
                    <button key={i} type="button" class="ec-ghost rs-reply" onClick={() => setAnswers([...answers, i])}>
                      {c}
                    </button>
                  ))}
                </>
              );
            })()
          ) : (
            <>
              <p>Bill aaya: {formatRupees(spot.total)}.</p>
              <div class="ec-form">
                <button type="button" onClick={() => void goOnDate("split")}>
                  Aadha-aadha ({formatRupees(spot.split)})
                </button>
                <button type="button" onClick={() => void goOnDate("treat")}>
                  Main dunga/dungi ({formatRupees(spot.total)})
                </button>
              </div>
            </>
          )}
          <button
            type="button"
            class="ec-ghost"
            onClick={() => {
              setDating(null);
              setAnswers([]);
            }}
          >
            Rehne do
          </button>
        </section>
      ) : (
        <section class="ec-card">
          <h3>Date pe chalein?</h3>
          {d.datedToday && <p class="ec-muted">Aaj date ho gayi. Kal phir.</p>}
          <ul class="ec-list rs-list">
            {d.spots.map((s) => (
              <li key={s.id} class="ec-row">
                <span class="ec-grow">
                  <strong>{s.name}</strong>
                  <small>"{s.ask}"</small>
                  <small>
                    {placesText(s.places, homeAreaId)} · {hours(s.hours)} · ~{formatRupees(s.split)} each
                  </small>
                </span>
                <button type="button" disabled={d.datedToday} onClick={() => setDating(s.id)}>
                  Yahan hoon
                </button>
              </li>
            ))}
          </ul>
          <button type="button" class="ec-ghost" onClick={() => void run("/rishte/dating/opt-in", { on: false })}>
            Pyaar se alvida (opt out)
          </button>
        </section>
      )}
    </>
  );
}

type Wedding = RishteView["weddings"][number];

function Shaadi({ view, run, tell, homeAreaId }: PaneProps) {
  const [playing, setPlaying] = useState<Wedding | null>(null);
  if (playing) {
    return (
      <Baraat
        wedding={playing}
        done={async (taps, answer) => {
          setPlaying(null);
          const r = await run("/rishte/wedding/attend", { inviteId: playing.id, taps, answer });
          const night = r?.night as
            | {
                dhol: string;
                hits: number;
                relative: { who: string; answer: string; back: string };
                outfitLine: string;
                shagunLine: string;
                photos: string[];
                mood: number;
              }
            | undefined;
          if (!night) return;
          tell([
            `🥁 Dhol: ${night.hits}/${DHOL_BEATS}. ${night.dhol}`,
            night.outfitLine,
            `${night.relative.who}: You: "${night.relative.answer}" ${night.relative.back}`,
            "Buffet: paneer teen tarah ka, gulab jamun anginat. Pet full.",
            night.shagunLine,
            ...night.photos.map((p) => `📸 ${p}`),
            `Raat 1 baje ghar. Thak gaye, par khush. Mood +${night.mood}`,
          ]);
        }}
      />
    );
  }
  if (view.weddings.length === 0) {
    return (
      <section class="ec-card">
        <h3>Koi invite nahi abhi</h3>
        <p class="ec-muted">
          Shaadi season Nov-Feb, aur kuch muhurat April-May mein. Invite WhatsUpp pe aayega, do hafte pehle.
        </p>
      </section>
    );
  }
  return (
    <>
      {view.weddings.map((w) => {
        const r = w.rsvp;
        const answered = r?.going || r?.settled;
        return (
          <section key={w.id} class="ec-card rs-invite">
            <h3>{w.couple}</h3>
            <p class="rs-card">{w.card}</p>
            <small>
              {placesText([w.venue.place], homeAreaId)} · {hours(w.hours)} ·{" "}
              {w.phase === "tonight" ? "AAJ RAAT!" : w.phase === "upcoming" ? "upcoming" : "ho gayi"}
            </small>
            {r?.attended ? (
              <p class="ec-result">Ho aaye! 📸 Shaadi mubarak.</p>
            ) : w.phase === "over" ? (
              <p class="ec-muted">{r?.going ? "Nahi ja paaye." : "Nahi gaye."}</p>
            ) : !answered ? (
              <div class="ec-form">
                <button type="button" onClick={() => void run("/rishte/wedding/rsvp", { inviteId: w.id, going: true })}>
                  Haan, aaunga 🙏
                </button>
                <button
                  type="button"
                  class="ec-ghost"
                  onClick={() => void run("/rishte/wedding/rsvp", { inviteId: w.id, going: false })}
                >
                  Nahi ho payega
                </button>
              </div>
            ) : !r?.going ? (
              <p class="ec-muted">
                Mana kar diya. {w.host === "cousin" ? "Mummy ne aah bhari." : "Dost thoda naraaz."}
              </p>
            ) : (
              <>
                <div class="ec-form">
                  {r.outfit ? (
                    <span>👔 Outfit: {r.outfit === "own" ? "apna" : "kiraye ka"} ✓</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void run("/rishte/wedding/outfit", { inviteId: w.id, mode: "own" })}
                      >
                        Apni sherwani/lehenga
                      </button>
                      <button
                        type="button"
                        onClick={() => void run("/rishte/wedding/outfit", { inviteId: w.id, mode: "rent" })}
                      >
                        Kiraye pe ({formatRupees(view.outfitRent)})
                      </button>
                    </>
                  )}
                </div>
                <div class="ec-form">
                  {r.shagun > 0 ? (
                    <span>✉️ Shagun {formatRupees(r.shagun)} ✓</span>
                  ) : (
                    view.shagun.map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => void run("/rishte/wedding/shagun", { inviteId: w.id, amount: a })}
                      >
                        ✉️ {formatRupees(a)}
                      </button>
                    ))
                  )}
                </div>
                {w.phase === "tonight" && (
                  <button type="button" onClick={() => setPlaying(w)}>
                    Shaadi mein pahunch gaye! 🎉
                  </button>
                )}
              </>
            )}
          </section>
        );
      })}
    </>
  );
}

/** The baraat: tap on the dhol's beat, then face the relative's question. */
function Baraat({ wedding, done }: { wedding: Wedding; done: (taps: number[], answer: number) => void }) {
  const [beat, setBeat] = useState(-1);
  const [over, setOver] = useState(false);
  const taps = useRef<number[]>([]);
  const start = useRef(0);

  useEffect(() => {
    // A short count-in, then the beat; a tap is timed from the first beat.
    const lead = 1_000;
    start.current = performance.now() + lead;
    let n = 0;
    let id: ReturnType<typeof setInterval> | undefined;
    const first = setTimeout(() => {
      const tick = () => {
        if (n >= DHOL_BEATS) {
          clearInterval(id);
          setOver(true);
          return;
        }
        sfx("dhol");
        setBeat(n++);
      };
      tick();
      id = setInterval(tick, DHOL_BEAT_MS);
    }, lead);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  if (over) {
    const q = wedding.relative;
    return (
      <section class="ec-card">
        <h3>{q.who} aa gayi/gaye…</h3>
        <p>"{q.line}"</p>
        {q.choices.map((c, i) => (
          <button key={i} type="button" class="ec-ghost rs-reply" onClick={() => done(taps.current, i)}>
            {c}
          </button>
        ))}
      </section>
    );
  }
  return (
    <section class="ec-card rs-baraat">
      <h3>🥁 Baraat! Dhol ki taal pe naacho</h3>
      <p class="ec-muted">Har "DHUMM" pe tap karo. {beat < 0 ? "Ready…" : `${beat + 1}/${DHOL_BEATS}`}</p>
      <button
        type="button"
        class={`rs-dhol${beat >= 0 ? ` pulse-${beat % 2}` : ""}`}
        onPointerDown={() => taps.current.push(performance.now() - start.current)}
      >
        {beat < 0 ? "…" : "DHUMM"}
      </button>
    </section>
  );
}

function MummyPapa({ view, run, tell, homeAreaId }: PaneProps) {
  const v = view.visit;
  if (!v) {
    return (
      <section class="ec-card">
        <h3>Mummy-Papa</h3>
        <p class="ec-muted">
          Saal mein ek-do baar Dilli aate hain. Family call mein teen hafte pehle bata denge. Phone uthate rehna!
        </p>
      </section>
    );
  }
  const s = v.state;
  const day = (d: { day: number; month: number }) => `${d.day}/${d.month}`;
  const step = async (path: string, body: unknown, line?: (r: Record<string, unknown>) => string | undefined) => {
    const r = await run(path, body);
    const said = r && line?.(r);
    if (said) tell([said]);
  };
  return (
    <>
      <section class="ec-card">
        <h3>
          Mummy-Papa aa rahe hain! {day(v.from)}-{day(v.to)}
        </h3>
        <p>"{v.line}"</p>
        <small>
          {v.arrival.name} · {v.arrival.how}
        </small>
        <div class="rs-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v.happiness}>
          <span style={{ width: `${v.happiness}%` }} />
        </div>
        <small>Khushi: {v.happiness}/100</small>
      </section>
      {s.done ? (
        <section class="ec-card">
          <p class="ec-result">Mummy-Papa ghar laut gaye. Bag mein ladoo aur achaar hain (Jhola dekho). ❤️</p>
        </section>
      ) : (
        <section class="ec-card">
          <ul class="ec-list rs-list">
            <li class="ec-row">
              <span class="ec-grow">
                <strong>{s.cleaned ? "✓ " : ""}Kamra saaf karo</strong>
                <small>Ghar pe. Thakaan hogi, par Mummy notice karengi.</small>
              </span>
              <button type="button" disabled={s.cleaned} onClick={() => void step("/rishte/visit/clean", {})}>
                Jhaadu-pocha
              </button>
            </li>
            <li class="ec-row">
              <span class="ec-grow">
                <strong>{s.pickedUp ? "✓ " : ""}Lene jao</strong>
                <small>
                  {placesText([v.arrival.place], homeAreaId)}, {day(v.from)}, 07:00-16:00
                </small>
              </span>
              <button
                type="button"
                disabled={s.pickedUp}
                onClick={() => void step("/rishte/visit/pickup", {}, (r) => r.line as string)}
              >
                Station pe hoon
              </button>
            </li>
            {v.sights.map((sight) => (
              <li key={sight.id} class="ec-row">
                <span class="ec-grow">
                  <strong>
                    {s.seen.includes(sight.id) ? "✓ " : ""}
                    {sight.name}
                  </strong>
                  <small>
                    {placesText(sight.places, homeAreaId)} · 09:00-20:00
                    {sight.fee ? ` · ${formatRupees(sight.fee)}` : " · free"}
                  </small>
                </span>
                <button
                  type="button"
                  disabled={!s.pickedUp || s.seen.includes(sight.id)}
                  onClick={() =>
                    void step(
                      "/rishte/visit/show",
                      { sightId: sight.id },
                      (r) => (r.sight as { line: string } | undefined)?.line,
                    )
                  }
                >
                  Yahan hain
                </button>
              </li>
            ))}
            <li class="ec-row">
              <span class="ec-grow">
                <strong>{s.meal ? "✓ " : ""}Achhe restaurant mein khaana</strong>
                <small>
                  {placesText(v.mealPlaces, homeAreaId)} · {formatRupees(v.mealPrice)}
                </small>
              </span>
              <button
                type="button"
                disabled={!s.pickedUp || s.meal}
                onClick={() =>
                  void step(
                    "/rishte/visit/meal",
                    {},
                    () => "Papa ne bill uthane ki koshish ki. Tum jeete. Mummy proud.",
                  )
                }
              >
                Khaana khilao
              </button>
            </li>
          </ul>
          <button
            type="button"
            disabled={!s.pickedUp}
            onClick={() =>
              void step("/rishte/visit/farewell", {}, (r) => {
                const f = r.farewell as { line: string; money: number } | undefined;
                return f && `${f.line} (+${formatRupees(f.money)}, achaar, 2 ladoo)`;
              })
            }
          >
            Alvida (station tak chhod aao)
          </button>
        </section>
      )}
    </>
  );
}
