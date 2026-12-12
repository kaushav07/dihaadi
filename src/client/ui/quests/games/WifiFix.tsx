import { useEffect, useMemo, useState } from "preact/hooks";
import {
  CABLES,
  LIGHTS,
  type Light,
  makeWifi,
  pressLight,
  WIFI_LIVES,
  wifiScore,
} from "../../../../shared/quests/games";
import { Result } from "./Result";
import type { GameProps } from "./types";

/** How long the router stays dark before a pattern plays, and how long each step (lit or dark) lasts. */
export const PATTERN_PAUSE_MS = 800;
export const PATTERN_STEP_MS = 380;
const WAITING = -2;

/**
 * Where a pattern of `length` lights is, `elapsedMs` after it was due: the opening pause ("wait"),
 * a frame index (even = a light on, odd = the dark gap after it), or "done" for the Player's turn.
 */
export function patternFrame(elapsedMs: number, length: number): number | "wait" | "done" {
  if (elapsedMs < PATTERN_PAUSE_MS) return "wait";
  const frame = Math.floor((elapsedMs - PATTERN_PAUSE_MS) / PATTERN_STEP_MS);
  return frame >= length * 2 ? "done" : frame;
}

const LIGHT_LABEL: Record<Light, string> = { red: "Laal", amber: "Peela", green: "Hara", blue: "Neela" };

/**
 * Step one: pull the right cable, going by what the neighbour describes. Step two: the router reboots and
 * flashes its lights in a pattern; press them back in the same order, three rounds, each one longer.
 */
export function WifiFix({ seed, finish, pass }: GameProps & { pass: number }) {
  const puzzle = useMemo(() => makeWifi(seed), [seed]);
  const [stage, setStage] = useState<"cable" | "reboot" | "over">("cable");
  const [mistakes, setMistakes] = useState(0);
  const [round, setRound] = useState(0);
  const [pressed, setPressed] = useState<Light[]>([]);
  /** Which step of the pattern is lit while it plays; WAITING before it starts; -1 when it is the Player's turn. */
  const [lit, setLit] = useState(-1);
  const [replay, setReplay] = useState(0);
  const [note, setNote] = useState("");
  const seq = puzzle.rounds[round] ?? [];
  const playing = stage === "reboot" && lit !== -1;

  // Play the pattern: a dark beat first (so a new round never starts under the Player's finger),
  // then light each step in turn.
  useEffect(() => {
    if (stage !== "reboot") return;
    const start = Date.now();
    setLit(WAITING);
    const id = setInterval(() => {
      const frame = patternFrame(Date.now() - start, seq.length);
      if (frame === "done") {
        clearInterval(id);
        setLit(-1);
      } else setLit(frame === "wait" ? WAITING : frame);
    }, 40);
    return () => clearInterval(id);
  }, [stage, round, replay, seq.length]);

  const litLight = playing && lit >= 0 && lit % 2 === 0 ? (seq[lit / 2] ?? null) : null;

  function pullCable(id: string) {
    if (id === puzzle.cable) {
      setNote("Sahi taar! Router restart ho raha hai…");
      setStage("reboot");
    } else {
      setNote("Galat taar! Router ne zor se beep kiya.");
      lose();
    }
  }

  function lose() {
    setMistakes((m) => {
      if (m + 1 >= WIFI_LIVES) setStage("over");
      return m + 1;
    });
  }

  function press(light: Light) {
    if (stage !== "reboot" || playing) return;
    const r = pressLight(seq, pressed, light);
    if (r === "wrong") {
      setNote("Galat batti! Pattern phir se dekho.");
      setPressed([]);
      setReplay((n) => n + 1);
      lose();
    } else if (r === "right") setPressed([...pressed, light]);
    else if (round + 1 >= puzzle.rounds.length) {
      setNote("Internet aa gaya!");
      setStage("over");
    } else {
      setPressed([]);
      setRound(round + 1);
      setNote("Agla pattern, thoda lamba.");
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const i = Number(e.key) - 1;
      const light = LIGHTS[i];
      if (light) press(light);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const solved = stage === "over" && mistakes < WIFI_LIVES;
  const score = wifiScore(mistakes, solved);
  return (
    <div class="qg qg-wifi">
      <div class="qg-bar">
        <span>{"❤️".repeat(Math.max(0, WIFI_LIVES - mistakes)) || "💔"}</span>
        <span>{stage === "cable" ? "Taar chuno" : `Round ${round + 1}/${puzzle.rounds.length}`}</span>
      </div>
      {stage === "cable" && (
        <>
          <p class="qg-clue">📞 "{puzzle.clue} nikaal ke wapas laga do."</p>
          <div class="qg-cables">
            {CABLES.map((c) => (
              <button type="button" key={c.id} class={`qg-cable qg-cable-${c.colour}`} onClick={() => pullCable(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
        </>
      )}
      {stage !== "cable" && (
        <>
          <div class="qg-router">
            {LIGHTS.map((l, i) => (
              <button
                type="button"
                key={l}
                class={`qg-light qg-light-${l}${litLight === l ? " qg-light-lit" : ""}`}
                disabled={stage === "over"}
                onClick={() => press(l)}
              >
                <span>{LIGHT_LABEL[l]}</span>
                <kbd>{i + 1}</kbd>
              </button>
            ))}
          </div>
          <p class="qg-progress">
            {pressed.map((_, i) => (
              <i key={`${round}-${i}`} />
            ))}
            {seq.slice(pressed.length).map((_, i) => (
              <b key={`${round}-r${i}`} />
            ))}
          </p>
        </>
      )}
      <p class="qg-hint">{note || "Router ki batti dekh ke batao."}</p>
      {stage === "over" && (
        <Result
          score={score}
          pass={pass}
          note={solved ? `${mistakes} galti, Wi-Fi chal gaya.` : "Router ne haar maan li."}
          onDone={() => finish(score)}
        />
      )}
    </div>
  );
}
