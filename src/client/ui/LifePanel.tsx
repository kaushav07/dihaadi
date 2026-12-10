import { useEffect, useState } from "preact/hooks";
import cities from "../../../data/map/cities.json";
import { collegeTiers, degrees } from "../../shared/backgrounds";
import { START_OVER_PHRASE } from "../../shared/life";
import type { Area, City } from "../../shared/schema/map";
import { formatLevel } from "../../shared/skill-level";
import type { Bridge } from "../bridge";

const areaFiles = import.meta.glob<Area[]>("../../../data/map/areas/*.json", { eager: true, import: "default" });
const areas: Area[] = Object.values(areaFiles).flat();
const cityList = cities as City[];

type Life = {
  degreeId: string;
  collegeTierId: string;
  cityId: string;
  areaId: string;
  bankBalance: number;
  skills: Record<string, number>;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const titleCase = (id: string) => id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Start your Life when you have none; show it (with a way to start over) when you do. */
export function LifePanel({ bridge }: { bridge: Bridge }) {
  // undefined = loading, null = no Life (or not signed in)
  const [life, setLife] = useState<Life | null | undefined>(undefined);

  async function load() {
    const res = await fetch("/api/life");
    setLife(res.ok ? ((await res.json()) as Life) : null);
  }

  useEffect(() => {
    load().catch(() => setLife(null));
  }, []);

  // A fare (or anything else) changed the bank balance.
  useEffect(() => bridge.on("life:changed", () => void load().catch(() => {})), [bridge]);

  if (life === undefined) return null;
  return (
    <div class="life-panel">
      {life ? (
        <LifeSummary life={life} onErased={() => setLife(null)} />
      ) : (
        <StartLife
          onCreated={(created) => {
            setLife(created);
            bridge.emit("life:started", undefined);
          }}
        />
      )}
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

function LifeSummary({ life, onErased }: { life: Life; onErased: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const area = areas.find((a) => a.id === life.areaId);
  const city = cityList.find((c) => c.id === life.cityId);
  const topSkills = Object.entries(life.skills)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3);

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
    <div>
      <h2>Your Life</h2>
      <p>
        Single room in {area?.name ?? life.areaId}, {city?.name ?? life.cityId}
      </p>
      <p>Bank balance: {rupees(life.bankBalance)}</p>
      <p>Top skills: {topSkills.map(([id, level]) => `${titleCase(id)} ${formatLevel(level)}`).join(", ")}</p>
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
