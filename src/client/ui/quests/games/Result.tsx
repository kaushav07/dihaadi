import { focusOnMount } from "./types";

/** The end card of a mini-game: the score and a button to carry on. */
export function Result({
  score,
  pass,
  note,
  onDone,
}: {
  score: number;
  pass: number;
  note: string;
  onDone: () => void;
}) {
  const ok = score >= pass;
  return (
    <div class={ok ? "qg-result qg-result-ok" : "qg-result"}>
      <strong>{ok ? "Shabaash!" : "Thoda aur…"}</strong>
      <span>
        Score {score} / 100 (chahiye {pass})
      </span>
      <small>{note}</small>
      <button type="button" class="qg-btn qg-btn-go" onClick={onDone} ref={focusOnMount}>
        {ok ? "Aage badho" : "Theek hai"}
      </button>
    </div>
  );
}
