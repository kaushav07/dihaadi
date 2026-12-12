import { useEffect, useState } from "preact/hooks";
import { inSeason, inWindow, nextStep, reachableFrom, windowText } from "../../../shared/quests/engine";
import { quests } from "../../../shared/quests/quests";
import { dayHere } from "../../game/world-day";
import { worldHour } from "../../game/world-hour";
import { fetchStory, type StoryState } from "../../net/social";
import { activeQuests, questState, questStatus, refreshQuests, useQuestState } from "../quests/store";
import "./KaamChalu.css";

/** "Kaam Chalu": the side quest log. What is in hand, what is done today, and where to look for more. */
export function KaamChalu({ areaId }: { areaId: string }) {
  const state = useQuestState();
  const [story, setStory] = useState<StoryState | null>(null);
  useEffect(() => {
    void refreshQuests();
    void fetchStory().then(setStory);
  }, []);
  const chapter = story?.current;
  const active = activeQuests();
  const done = quests.filter((q) => questStatus(q.id) === "done");
  const hour = worldHour();
  const today = dayHere(null);
  const festivals = today.festivals.map((f) => f.festival.id);
  const open = quests.filter(
    (q) => questStatus(q.id) === "none" && inSeason(q, festivals, today.day.month) && reachableFrom(q, areaId),
  );
  // Festival quests first (they do not wait), then quests whose giver is around right now.
  const now = (q: (typeof open)[number]) => (q.festival ? 0 : 1) + (inWindow(q.hours, hour) ? 0 : 2);
  const hints = [...open].sort((a, b) => now(a) - now(b)).slice(0, 6);

  return (
    <div class="kc">
      {chapter && (
        <section>
          <h3>Kahaani</h3>
          <article class={chapter.met ? "kc-card kc-done" : "kc-card"}>
            <strong>
              Chapter {chapter.n}: {chapter.title}
            </strong>
            <span>{chapter.goal.text}</span>
            <small>
              {chapter.progress.map((p) => `${p.have}/${p.need}`).join(" · ")}
              {chapter.met ? " · Kahaani app mein pura karo!" : ""}
            </small>
          </article>
        </section>
      )}
      <section>
        <h3>Abhi chal raha hai</h3>
        {active.length === 0 && <p class="kc-empty">Koi kaam nahi. Gali mein "!" wale logon se baat karo.</p>}
        {active.map(({ quest }) => (
          <article key={quest.id} class="kc-card">
            <strong>{quest.title}</strong>
            <span>{nextStep(quest)}</span>
            {quest.objective.kind === "act" && (
              <small>
                {Math.min(quest.objective.count, state.progress[quest.id] ?? 0)}/{quest.objective.count} ho gaya
              </small>
            )}
            <small>Inaam ₹{quest.reward.money}</small>
          </article>
        ))}
      </section>
      <section>
        <h3>Aaj ho gaya</h3>
        {done.length === 0 && <p class="kc-empty">Abhi kuch nahi. Kal phir naya din.</p>}
        {done.map((q) => (
          <article key={q.id} class="kc-card kc-done">
            <strong>✓ {q.title}</strong>
            <small>+₹{state.rows[q.id]?.reward ?? q.reward.money}</small>
          </article>
        ))}
      </section>
      {hints.length > 0 && (
        <section>
          <h3>Kahan milega kaam?</h3>
          {hints.map((q) => (
            <article key={q.id} class="kc-card kc-hint">
              <span>{q.hint}</span>
              <small>
                {q.giver.name} · {windowText(q.hours)}
                {inWindow(q.hours, hour) ? " · abhi hai" : ""}
              </small>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
