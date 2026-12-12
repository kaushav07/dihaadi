import { useEffect, useState } from "preact/hooks";
import { currentStep, HINTS, MUMMY_WELCOME, type Tutorial } from "../../shared/tutorial";
import { fetchTutorial, passTutorialStep, skipTutorialNow } from "../net/passport";
import "./TutorialHint.css";

/**
 * The first-day hint bubble: Mummy's welcome once at the start, then the current step's hint.
 * "Theek hai" passes the step; "Skip" ends the whole tutorial.
 */
export function TutorialHint({ onPhone }: { onPhone: () => void }) {
  const [t, setT] = useState<Tutorial | null>(null);
  const [line, setLine] = useState(0);
  useEffect(() => {
    let alive = true;
    void fetchTutorial().then((x) => alive && setT(x));
    return () => {
      alive = false;
    };
  }, []);

  const step = t ? currentStep(t) : null;
  if (!t || t.done || t.skipped || step === null) return null;
  const hint = HINTS[step];
  const welcome = step === "welcome";
  const text = welcome ? (MUMMY_WELCOME[line] ?? hint.text) : hint.text;
  const lastLine = !welcome || line >= MUMMY_WELCOME.length - 1;

  const next = async () => {
    if (!lastLine) return setLine(line + 1);
    const after = await passTutorialStep(step);
    if (after) setT(after);
    if (step === "phone") onPhone();
  };

  return (
    <aside class="tut-hint" aria-live="polite">
      <p>
        {welcome && <b>Mummy: </b>}
        {text}
      </p>
      <div class="tut-row">
        <button type="button" onClick={() => void skipTutorialNow().then((x) => x && setT(x))}>
          Skip
        </button>
        <button type="button" class="tut-ok" onClick={() => void next()}>
          {lastLine ? "Theek hai" : "Aage"}
        </button>
      </div>
    </aside>
  );
}
