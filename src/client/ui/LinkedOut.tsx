import { useEffect, useState } from "preact/hooks";
import { companies } from "../../shared/companies";
import { headlineSlots, headlineTemplates, templateSlots } from "../../shared/linkedout";
import { apiFetch } from "../api";
import { formatCtc, formatGameDateKey, JobPostings, MyApplications } from "./Jobs";
import { Feed, ProfilePosts } from "./LinkedOutFeed";
import { Messages, useUnreadCount } from "./Messages";
import { OpenToWorkBadge, OpenToWorkToggle, type ProfileSkill, SkillList, Viewers } from "./Rituals";

type Profile = {
  id: string;
  name: string;
  avatarUrl: string | null;
  headline: { text: string; templateId: string | null; values: Record<string, string> };
  /** The Dilli Diary badge title shown beside the headline. */
  title: Title | null;
  /** Own profile only: every badge title earned, to choose from. */
  titles?: Title[];
  currentJob: {
    companyName: string;
    roleName: string;
    title: string;
    ctc?: number;
    startedGameDate: string;
  } | null;
  tenure: { totalDays: number; label: string };
  skills: ProfileSkill[];
  openToWork: boolean;
  achievements: { id: string; name: string; description: string }[];
  counts: { connections: number; followers: number };
  /** How you stand with this Player; null on your own profile. */
  relationship: Relationship | null;
  /** Set when this is a Scripted Character rather than a real Player. */
  scripted: { companyName: string; title: string } | null;
};

type Title = { badgeId: string; text: string };

type Relationship = { connection: "none" | "pending_out" | "pending_in" | "connected"; following: boolean };
type NetworkPerson = { id: string; name: string; avatarUrl: string | null };

type Hit = { id: string; name: string; avatarUrl: string | null; openToWork: boolean };
type Page =
  | { kind: "feed" }
  | { kind: "me" }
  | { kind: "player"; id: string }
  | { kind: "search" }
  | { kind: "network" }
  | { kind: "jobs" }
  | { kind: "applications" }
  | { kind: "viewers" }
  | { kind: "messages" };

/** The LinkedOut app on the laptop: your CV, other Players' CVs, and search. */
export function LinkedOut() {
  const [page, setPage] = useState<Page>({ kind: "feed" });
  const [unread, setUnread] = useUnreadCount();
  return (
    <div class="lo">
      <header class="lo-bar">
        <span class="lo-logo">
          Linked<span>Out</span>
        </span>
        <nav>
          <button type="button" onClick={() => setPage({ kind: "feed" })} aria-current={page.kind === "feed"}>
            Feed
          </button>
          <button type="button" onClick={() => setPage({ kind: "me" })} aria-current={page.kind === "me"}>
            Me
          </button>
          <button type="button" onClick={() => setPage({ kind: "jobs" })} aria-current={page.kind === "jobs"}>
            Jobs
          </button>
          <button
            type="button"
            onClick={() => setPage({ kind: "applications" })}
            aria-current={page.kind === "applications"}
          >
            Applications
          </button>
          <button type="button" onClick={() => setPage({ kind: "search" })} aria-current={page.kind === "search"}>
            Search
          </button>
          <button type="button" onClick={() => setPage({ kind: "network" })} aria-current={page.kind === "network"}>
            My Network
          </button>
          <button type="button" onClick={() => setPage({ kind: "messages" })} aria-current={page.kind === "messages"}>
            Messages
            {unread > 0 && <span class="lo-badge">{unread}</span>}
          </button>
          <button type="button" onClick={() => setPage({ kind: "viewers" })} aria-current={page.kind === "viewers"}>
            Viewers
          </button>
        </nav>
      </header>
      {page.kind === "feed" && <Feed onOpen={(id) => setPage({ kind: "player", id })} />}
      {page.kind === "me" && (
        <ProfilePage url="/api/linkedout/me" own onOpen={(id) => setPage({ kind: "player", id })} />
      )}
      {page.kind === "player" && (
        <ProfilePage
          key={page.id}
          url={`/api/linkedout/players/${page.id}`}
          onOpen={(id) => setPage({ kind: "player", id })}
        />
      )}
      {page.kind === "network" && <Network onOpen={(id) => setPage({ kind: "player", id })} />}
      {page.kind === "messages" && <Messages unread={unread} onUnread={setUnread} />}
      {page.kind === "search" && <Search onOpen={(id) => setPage({ kind: "player", id })} />}
      {page.kind === "viewers" && <Viewers onOpen={(id) => setPage({ kind: "player", id })} />}
      {page.kind === "jobs" && <JobPostings />}
      {page.kind === "applications" && <MyApplications onJob={() => setPage({ kind: "me" })} />}
    </div>
  );
}

function ProfilePage({ url, own, onOpen }: { url: string; own?: boolean; onOpen: (id: string) => void }) {
  // undefined = loading, null = could not load
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<Profile>) : null))
      .then(setProfile)
      .catch(() => setProfile(null));
  }, [url]);

  if (profile === undefined) return <p>Loading…</p>;
  if (profile === null) return <p role="alert">Could not load this profile.</p>;
  return (
    <article class="lo-profile">
      <div class="lo-head">
        {profile.avatarUrl ? (
          <img class="lo-avatar" src={profile.avatarUrl} alt="" />
        ) : (
          <div class="lo-avatar lo-avatar-blank">{profile.name.slice(0, 1).toUpperCase()}</div>
        )}
        <div>
          <h3>
            {profile.name} {profile.scripted && <ScriptedBadge />} {profile.openToWork && <OpenToWorkBadge />}
          </h3>
          <p class="lo-headline">{profile.headline.text}</p>
          {profile.title && <TitleBadge text={profile.title.text} />}
          <p class="lo-muted">
            {profile.currentJob
              ? `${profile.currentJob.title} at ${profile.currentJob.companyName}`
              : profile.scripted
                ? `${profile.scripted.title} at ${profile.scripted.companyName}`
                : "No current Job"}{" "}
            · Tenure: {profile.tenure.label}
          </p>
          {profile.currentJob?.ctc !== undefined && (
            <p class="lo-muted">
              CTC {formatCtc(profile.currentJob.ctc)} · joined {formatGameDateKey(profile.currentJob.startedGameDate)}
            </p>
          )}
        </div>
      </div>
      <p class="lo-muted">
        {profile.counts.connections} {profile.counts.connections === 1 ? "connection" : "connections"} ·{" "}
        {profile.counts.followers} {profile.counts.followers === 1 ? "follower" : "followers"}
      </p>
      {profile.relationship && (
        <NetworkActions
          id={profile.id}
          relationship={profile.relationship}
          onChange={(next, delta) =>
            setProfile({
              ...profile,
              relationship: next,
              counts: {
                connections: profile.counts.connections + delta.connections,
                followers: profile.counts.followers + delta.followers,
              },
            })
          }
        />
      )}
      {own && (
        <OpenToWorkToggle
          initial={profile.openToWork}
          onChange={(openToWork) => setProfile({ ...profile, openToWork })}
        />
      )}
      {own && !editing && (
        <button type="button" onClick={() => setEditing(true)}>
          Edit headline
        </button>
      )}
      {own && profile.titles && profile.titles.length > 0 && (
        <TitlePicker titles={profile.titles} current={profile.title} onSaved={setProfile} />
      )}
      {own && editing && (
        <HeadlineEditor
          profile={profile}
          onSaved={(p) => {
            setProfile(p);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}
      <h4>Skills</h4>
      <SkillList
        key={profile.id}
        playerId={profile.id}
        skills={profile.skills}
        canEndorse={profile.relationship?.connection === "connected"}
      />
      <h4>Achievements</h4>
      {profile.achievements.length === 0 ? (
        <p class="lo-muted">No Achievements yet. Go get one.</p>
      ) : (
        <ul class="lo-list">
          {profile.achievements.map((a) => (
            <li key={a.id}>
              {a.name}
              <br />
              <span class="lo-muted">{a.description}</span>
            </li>
          ))}
        </ul>
      )}
      <ProfilePosts playerId={profile.id} onOpen={onOpen} />
    </article>
  );
}

type Delta = { connections?: number; followers?: number };

/** Connect and Follow buttons for another Player's profile. */
function NetworkActions(props: {
  id: string;
  relationship: Relationship;
  onChange: (next: Relationship, delta: { connections: number; followers: number }) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const { connection, following } = props.relationship;

  async function call(method: string, path: string, next: Partial<Relationship>, delta: Delta) {
    setError(null);
    const res = await apiFetch(`/api/linkedout${path}`, { method });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(
        body?.error === "too_many_pending"
          ? "Too many requests waiting. Let some get answered."
          : "That did not work. Try again.",
      );
      return;
    }
    // A Scripted Character accepts at once, so a request can come back already connected.
    const sent = (await res.json().catch(() => null)) as { state?: string } | null;
    const accepted = next.connection === "pending_out" && sent?.state === "connected";
    props.onChange(
      { ...props.relationship, ...(accepted ? { connection: "connected" as const } : next) },
      { connections: accepted ? 1 : (delta.connections ?? 0), followers: delta.followers ?? 0 },
    );
  }

  const base = `/connections/${props.id}`;
  return (
    <div class="lo-actions">
      {connection === "none" && (
        <button type="button" onClick={() => call("POST", base, { connection: "pending_out" }, {})}>
          Connect
        </button>
      )}
      {connection === "pending_out" && (
        <button type="button" onClick={() => call("DELETE", `${base}/request`, { connection: "none" }, {})}>
          Pending (withdraw)
        </button>
      )}
      {connection === "pending_in" && (
        <>
          <button
            type="button"
            onClick={() => call("POST", `${base}/accept`, { connection: "connected" }, { connections: 1 })}
          >
            Accept
          </button>
          <button type="button" onClick={() => call("POST", `${base}/decline`, { connection: "none" }, {})}>
            Decline
          </button>
        </>
      )}
      {connection === "connected" && (
        <button type="button" onClick={() => call("DELETE", base, { connection: "none" }, { connections: -1 })}>
          Connected (remove)
        </button>
      )}
      <button
        type="button"
        aria-pressed={following}
        onClick={() =>
          call(
            following ? "DELETE" : "POST",
            `/follows/${props.id}`,
            { following: !following },
            { followers: following ? -1 : 1 },
          )
        }
      >
        {following ? "Following" : "Follow"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

type NetworkPage = { items: NetworkPerson[]; nextCursor: string | null };
type Section = "incoming" | "outgoing" | "connections";
const SECTION_PATH: Record<Section, string> = {
  incoming: "/api/linkedout/requests/incoming",
  outgoing: "/api/linkedout/requests/outgoing",
  connections: "/api/linkedout/connections",
};

/** The My Network tab: requests to answer, requests you sent, and your connections. */
function Network({ onOpen }: { onOpen: (id: string) => void }) {
  // Bumped after an answer so every list reloads.
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion(version + 1);
  return (
    <div>
      <Suggestions version={version} onOpen={onOpen} onConnected={refresh} />
      <NetworkSection
        title="Requests for you"
        section="incoming"
        version={version}
        onOpen={onOpen}
        onAnswered={refresh}
      />
      <NetworkSection
        title="Requests you sent"
        section="outgoing"
        version={version}
        onOpen={onOpen}
        onAnswered={refresh}
      />
      <NetworkSection
        title="Connections"
        section="connections"
        version={version}
        onOpen={onOpen}
        onAnswered={refresh}
      />
    </div>
  );
}

/** A small "Scripted" marker: the world is honest about who is a game-controlled person. */
function ScriptedBadge() {
  return (
    <span class="lo-scripted" title="A Scripted Character: a game-controlled person, not a real Player">
      Scripted
    </span>
  );
}

type Suggestion = {
  id: string;
  name: string;
  headline: string;
  scripted: { companyName: string; title: string };
};

/** Scripted Characters to connect with, so a new Player has someone to start with. */
function Suggestions(props: { version: number; onOpen: (id: string) => void; onConnected: () => void }) {
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/linkedout/suggestions")
      .then((r) => (r.ok ? (r.json() as Promise<{ items: Suggestion[] }>) : null))
      .then((body) => setItems(body?.items ?? []))
      .catch(() => setItems([]));
  }, [props.version]);

  async function connect(id: string) {
    setError(null);
    const res = await apiFetch(`/api/linkedout/connections/${id}`, { method: "POST" });
    if (res.ok) props.onConnected();
    else setError("That did not work. Try again.");
  }

  if (!items || items.length === 0) return null;
  return (
    <section>
      <h4>Suggested people</h4>
      {error && <p role="alert">{error}</p>}
      <ul class="lo-list">
        {items.map((p) => (
          <li key={p.id} class="lo-person">
            <span>
              <button type="button" class="lo-link" onClick={() => props.onOpen(p.id)}>
                {p.name}
              </button>{" "}
              <ScriptedBadge />
              <br />
              <span class="lo-muted">
                {p.scripted.title} at {p.scripted.companyName}
              </span>
            </span>
            <button type="button" onClick={() => connect(p.id)}>
              Connect
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NetworkSection(props: {
  title: string;
  section: Section;
  version: number;
  onOpen: (id: string) => void;
  onAnswered: () => void;
}) {
  const [items, setItems] = useState<NetworkPerson[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(after?: string) {
    setError(null);
    const base = SECTION_PATH[props.section];
    const res = await apiFetch(after ? `${base}?after=${encodeURIComponent(after)}` : base);
    if (!res.ok) {
      setError("Could not load this list.");
      return;
    }
    const body = (await res.json()) as NetworkPage;
    setItems(after ? [...(items ?? []), ...body.items] : body.items);
    setNext(body.nextCursor);
  }

  useEffect(() => {
    load();
  }, [props.version]);

  async function act(id: string, method: string, path: string) {
    const res = await apiFetch(`/api/linkedout/connections/${id}${path}`, { method });
    if (res.ok) props.onAnswered();
    else setError("That did not work. Try again.");
  }

  return (
    <section>
      <h4>{props.title}</h4>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p class="lo-muted">Nobody here yet.</p>}
      <ul class="lo-list">
        {items?.map((p) => (
          <li key={p.id} class="lo-person">
            <button type="button" class="lo-link" onClick={() => props.onOpen(p.id)}>
              {p.name}
            </button>
            {props.section === "incoming" && (
              <span class="lo-actions">
                <button type="button" onClick={() => act(p.id, "POST", "/accept")}>
                  Accept
                </button>
                <button type="button" onClick={() => act(p.id, "POST", "/decline")}>
                  Decline
                </button>
              </span>
            )}
            {props.section === "outgoing" && (
              <button type="button" onClick={() => act(p.id, "DELETE", "/request")}>
                Withdraw
              </button>
            )}
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" onClick={() => load(next)}>
          Load more
        </button>
      )}
    </section>
  );
}

function TitleBadge({ text }: { text: string }) {
  return (
    <p class="lo-title" title="Dilli Diary title">
      <span aria-hidden="true">📔</span> {text}
    </p>
  );
}

/** Pick which earned Dilli Diary title to wear as a headline badge (or none). */
function TitlePicker(props: { titles: Title[]; current: Title | null; onSaved: (p: Profile) => void }) {
  const [error, setError] = useState<string | null>(null);
  async function choose(badgeId: string) {
    setError(null);
    const res = await fetch("/api/linkedout/me/title", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ badgeId: badgeId === "" ? null : badgeId }),
    });
    if (res.ok) props.onSaved((await res.json()) as Profile);
    else setError("Could not change your title. Try again.");
  }
  return (
    <label class="lo-form">
      Headline badge
      <select value={props.current?.badgeId ?? ""} onChange={(e) => void choose(e.currentTarget.value)}>
        <option value="">None</option>
        {props.titles.map((t) => (
          <option key={t.badgeId} value={t.badgeId}>
            {t.text}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}

function HeadlineEditor(props: { profile: Profile; onSaved: (p: Profile) => void; onCancel: () => void }) {
  const [templateId, setTemplateId] = useState(props.profile.headline.templateId ?? headlineTemplates[0]?.id ?? "");
  const [values, setValues] = useState<Record<string, string>>(props.profile.headline.values);
  const [error, setError] = useState<string | null>(null);
  const template = headlineTemplates.find((t) => t.id === templateId);
  const slots = template ? templateSlots(template) : [];

  /** The chosen option for a slot, falling back to the first so every dropdown shows a real value. */
  const chosen = (slot: string) => values[slot] ?? headlineSlots[slot]?.[0]?.id ?? "";

  async function save(e: Event) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/linkedout/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ templateId, values: Object.fromEntries(slots.map((s) => [s, chosen(s)])) }),
    });
    if (res.ok) props.onSaved((await res.json()) as Profile);
    else setError("Could not save your headline. Try again.");
  }

  return (
    <form class="lo-form" onSubmit={save}>
      <label>
        Headline style
        <select value={templateId} onChange={(e) => setTemplateId(e.currentTarget.value)}>
          {headlineTemplates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.text}
            </option>
          ))}
        </select>
      </label>
      {slots.map((slot) => (
        <label key={slot}>
          {slot}
          <select value={chosen(slot)} onChange={(e) => setValues({ ...values, [slot]: e.currentTarget.value })}>
            {headlineSlots[slot]?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <div class="lo-actions">
        <button type="submit">Save</button>
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Search({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(after?: string) {
    setError(null);
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (company) params.set("company", company);
    if (after) params.set("after", after);
    const res = await fetch(`/api/linkedout/search?${params}`);
    if (!res.ok) {
      setError("Search failed. Try again.");
      return;
    }
    const body = (await res.json()) as { players: Hit[]; nextCursor: string | null };
    setHits(after ? [...(hits ?? []), ...body.players] : body.players);
    setNext(body.nextCursor);
  }

  return (
    <div>
      <form
        class="lo-form lo-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim() || company) run();
        }}
      >
        <input
          type="search"
          placeholder="Search people by name"
          value={q}
          maxLength={40}
          onInput={(e) => setQ(e.currentTarget.value)}
        />
        <select value={company} onChange={(e) => setCompany(e.currentTarget.value)} aria-label="Company">
          <option value="">Any Company</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button type="submit">Search</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {hits && hits.length === 0 && <p class="lo-muted">No one by that name. Try networking harder.</p>}
      <ul class="lo-list">
        {hits?.map((h) => (
          <li key={h.id}>
            <button type="button" class="lo-link" onClick={() => onOpen(h.id)}>
              {h.name}
            </button>{" "}
            {h.openToWork && <OpenToWorkBadge />}
          </li>
        ))}
      </ul>
      {next && (
        <button type="button" onClick={() => run(next)}>
          Load more
        </button>
      )}
    </div>
  );
}
