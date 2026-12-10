import { useEffect, useState } from "preact/hooks";
import { formatLevel } from "../../shared/skill-level";
import { apiFetch } from "../api";
import "./Rituals.css";

export type ProfileSkill = {
  id: string;
  name: string;
  level: number;
  maxLevel: number;
  endorsements: number;
  endorsedByMe: boolean;
};

/** The green "Open to Work" badge. */
export function OpenToWorkBadge() {
  return <span class="lo-open-to-work">Open to Work</span>;
}

/** Your own Open to Work switch. Turning it on tells everyone who views your profile, and HR once it exists. */
export function OpenToWorkToggle(props: { initial: boolean; onChange: (on: boolean) => void }) {
  const [on, setOn] = useState(props.initial);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setError(null);
    const next = !on;
    const res = await apiFetch("/api/linkedout/me/open-to-work", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ openToWork: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("Could not change that. Try again.");
      return;
    }
    setOn(next);
    props.onChange(next);
  }

  return (
    <div>
      <button type="button" aria-pressed={on} onClick={toggle}>
        {on ? "Open to Work: on" : "Open to Work: off"}
      </button>
      <p class="lo-muted">When on, everyone sees the badge, including HR.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/** A profile's Skills with endorsement counts, and an endorse button for Connections. */
export function SkillList(props: { playerId: string; skills: ProfileSkill[]; canEndorse: boolean }) {
  const [skills, setSkills] = useState(props.skills);
  const [error, setError] = useState<string | null>(null);

  async function toggle(skill: ProfileSkill) {
    setError(null);
    const res = await apiFetch(`/api/linkedout/players/${props.playerId}/skills/${skill.id}/endorsement`, {
      method: skill.endorsedByMe ? "DELETE" : "PUT",
    }).catch(() => null);
    if (!res?.ok) {
      setError("Could not endorse that. Try again.");
      return;
    }
    const delta = skill.endorsedByMe ? -1 : 1;
    setSkills(
      skills.map((s) =>
        s.id === skill.id ? { ...s, endorsedByMe: !s.endorsedByMe, endorsements: s.endorsements + delta } : s,
      ),
    );
  }

  if (skills.length === 0) return <p class="lo-muted">No Skills listed yet.</p>;
  return (
    <>
      <ul class="lo-list">
        {skills.map((s) => (
          <li key={s.id}>
            {s.name} <span class="lo-muted">level {formatLevel(s.level)}</span>
            {s.endorsements > 0 && (
              <span class="lo-muted">
                {" "}
                · {s.endorsements} {s.endorsements === 1 ? "endorsement" : "endorsements"}
              </span>
            )}
            {(props.canEndorse || s.endorsedByMe) && (
              <button type="button" class="lo-endorse" aria-pressed={s.endorsedByMe} onClick={() => toggle(s)}>
                {s.endorsedByMe ? "Endorsed" : "Endorse"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

type Viewer = { id: string; name: string; avatarUrl: string | null; viewedAt: number };

/** "Who viewed your profile": the last 30 days, loaded when you open the tab. */
export function Viewers({ onOpen }: { onOpen: (id: string) => void }) {
  const [items, setItems] = useState<Viewer[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(after?: string) {
    setError(null);
    const base = "/api/linkedout/me/viewers";
    const res = await apiFetch(after ? `${base}?after=${encodeURIComponent(after)}` : base);
    if (!res.ok) {
      setError("Could not load your viewers.");
      return;
    }
    const body = (await res.json()) as { items: Viewer[]; nextCursor: string | null };
    setItems(after ? [...(items ?? []), ...body.items] : body.items);
    setNext(body.nextCursor);
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <h4>Who viewed your profile</h4>
      <p class="lo-muted">The last 30 days. Someone who looked on several days appears once per day.</p>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p class="lo-muted">Nobody yet. Post more thought leadership.</p>}
      <ul class="lo-list">
        {items?.map((v) => (
          <li key={`${v.id}-${v.viewedAt}`}>
            <button type="button" class="lo-link" onClick={() => onOpen(v.id)}>
              {v.name}
            </button>{" "}
            <span class="lo-muted">{new Date(v.viewedAt).toLocaleDateString()}</span>
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" onClick={() => load(next)}>
          Load more
        </button>
      )}
    </div>
  );
}
