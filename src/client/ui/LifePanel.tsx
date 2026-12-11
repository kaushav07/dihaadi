import { useEffect, useState } from "preact/hooks";
import cities from "../../../data/map/cities.json";
import { collegeTiers, degrees } from "../../shared/backgrounds";
import { START_OVER_PHRASE } from "../../shared/life";
import type { Area, City } from "../../shared/schema/map";
import { formatLevel } from "../../shared/skill-level";
import { skills as allSkills } from "../../shared/skills";
import type { Bridge } from "../bridge";

const areaFiles = import.meta.glob<Area[]>("../../../data/map/areas/*.json", { eager: true, import: "default" });
const areas: Area[] = Object.values(areaFiles).flat();
const cityList = cities as City[];

export type Life = {
  degreeId: string;
  collegeTierId: string;
  cityId: string;
  areaId: string;
  bankBalance: number;
  skills: Record<string, number>;
};

const maxLevelOf = (id: string) => allSkills.find((s) => s.id === id)?.maxLevel ?? 10;
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const titleCase = (id: string) => id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
/** A Skill's own name ("DSA", "Code Review"), not its id title-cased ("Dsa"). */
export const skillName = (id: string) => allSkills.find((s) => s.id === id)?.name ?? titleCase(id);

/** The Player's Life: undefined while loading, null when there is none (or nobody is signed in). */
export function useLife(bridge: Bridge): [Life | null | undefined, (life: Life | null) => void] {
  const [life, setLife] = useState<Life | null | undefined>(undefined);

  useEffect(() => {
    const load = async () => {
      const res = await fetch("/api/life");
      setLife(res.ok ? ((await res.json()) as Life) : null);
    };
    load().catch(() => setLife(null));
    // A fare, pay day or rent changed the bank balance.
    return bridge.on("life:changed", () => void load().catch(() => {}));
  }, [bridge]);

  return [life, setLife];
}

/** The first screen of a new Player: pick a background and a home. */
export function StartLifeCard({ bridge, onCreated }: { bridge: Bridge; onCreated: (life: Life) => void }) {
  return (
    <div class="life-panel start-life">
      <StartLife
        onCreated={(created) => {
          onCreated(created);
          bridge.emit("life:started", undefined);
        }}
      />
    </div>
  );
}

function StartLife({ onCreated }: { onCreated: (life: Life) => void }) {
  const [degreeId, setDegreeId] = useState(degrees[0]?.id ?? "");
  const [collegeTierId, setCollegeTierId] = useState(collegeTiers[0]?.id ?? "");
  const [cityId, setCityId] = useState(cityList[0]?.id ?? "");
  const cityAreas = areas.filter((a) => a.cityId === cityId);
  const [areaId, setAreaId] = useState(cityAreas[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);

  function chooseCity(id: string) {
    setCityId(id);
    setAreaId(areas.find((a) => a.cityId === id)?.id ?? "");
  }

  async function submit(e: Event) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/life", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ degreeId, collegeTierId, cityId, areaId }),
    });
    if (res.ok) onCreated((await res.json()) as Life);
    else setError(res.status === 401 ? "Sign in first." : "Could not start your Life. Try again.");
  }

  const degree = degrees.find((d) => d.id === degreeId);
  return (
    <form onSubmit={submit}>
      <h2>Start your Life</h2>
      <label>
        Degree
        <select value={degreeId} onChange={(e) => setDegreeId(e.currentTarget.value)}>
          {degrees.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      {degree && <small>{degree.description}</small>}
      <label>
        College
        <select value={collegeTierId} onChange={(e) => setCollegeTierId(e.currentTarget.value)}>
          {collegeTiers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        City
        <select value={cityId} onChange={(e) => chooseCity(e.currentTarget.value)}>
          {cityList.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Area
        <select value={areaId} onChange={(e) => setAreaId(e.currentTarget.value)}>
          {cityAreas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={!areaId}>
        Start Life
      </button>
    </form>
  );
}

export function LifeSummary({ life, onErased }: { life: Life; onErased: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const area = areas.find((a) => a.id === life.areaId);
  const city = cityList.find((c) => c.id === life.cityId);
  const topSkills = Object.entries(life.skills)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5);

  async function startOver(e: Event) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/life", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirm: typed }),
    });
    if (res.ok) onErased();
    else setError("That is not the phrase.");
  }

  return (
    <div class="profile">
      <p>
        Single room in {area?.name ?? life.areaId}, {city?.name ?? life.cityId}
      </p>
      <p>Bank balance: {rupees(life.bankBalance)}</p>
      <h3>Top skills</h3>
      <ul class="skill-bars">
        {topSkills.map(([id, level]) => (
          <li key={id}>
            <span>{skillName(id)}</span>
            <span class="skill-bar">
              <span style={{ width: `${Math.min(100, (level / maxLevelOf(id)) * 100)}%` }} />
            </span>
            <span>{formatLevel(level).split(" ")[0]}</span>
          </li>
        ))}
      </ul>
      {!confirming && (
        <button type="button" onClick={() => setConfirming(true)}>
          Start over
        </button>
      )}
      {confirming && (
        <form aria-label="Start over" onSubmit={startOver}>
          <p>
            This erases your Life completely. Type <strong>{START_OVER_PHRASE}</strong> to confirm.
          </p>
          <input value={typed} onInput={(e) => setTyped(e.currentTarget.value)} autoComplete="off" />
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={typed !== START_OVER_PHRASE}>
            Erase my Life
          </button>
          <button type="button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}
