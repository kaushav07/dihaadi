import { useEffect, useState } from "preact/hooks";
import { realToGame } from "../../shared/clock";
import { companies } from "../../shared/companies";
import { apiFetch } from "../api";

type JdView = {
  roleName: string;
  level: string;
  title: string;
  skills: { skillId: string; name: string; minLevel: number }[];
  minTenureMonths: number;
  ctc: number;
  blurb: string;
  /** An entry-level opening open to every Background. */
  fresher?: boolean;
};

type PostingView = { id: string; companyId: string; companyName: string; month: string; jd: JdView };
type PostingsPage = {
  month: string;
  page: number;
  pages: number;
  postings: (PostingView & { applicationStatus: string | null; youQualify?: boolean })[];
};

type ApplicationView = {
  id: string;
  posting: PostingView;
  appliedAt: string;
  decidesAt: string;
  status: "pending" | "rejected" | "offered" | "accepted" | "expired";
  atsScore: number | null;
  atsReason: string | null;
  offerExpiresAt: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A real instant as World Clock game time, e.g. "4 Apr 2027, 09:00". */
export function formatGameTime(real: string | number): string {
  const t = realToGame(new Date(real).getTime());
  const hh = String(t.hour).padStart(2, "0");
  const mm = String(t.minute).padStart(2, "0");
  return `${t.day} ${MONTHS[t.month - 1]} ${t.year}, ${hh}:${mm}`;
}

/** A month key as people say it: "2025-04" is "Apr 2025". */
export function formatMonthKey(key: string): string {
  const [year, month] = key.split("-").map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  return name && year ? `${name} ${year}` : key;
}

/** A game date key as people say it: "2025-04-30" is "30 Apr 2025". */
export function formatGameDateKey(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  return name && year && day ? `${day} ${name} ${year}` : key;
}

export function formatCtc(ctc: number): string {
  return ctc >= 100_000 ? `₹${(ctc / 100_000).toFixed(1)} LPA` : `₹${ctc.toLocaleString("en-IN")} a year`;
}

const ERRORS: Record<string, string> = {
  already_applied: "You already applied to this one.",
  too_many_pending: "Ten applications are already waiting on the ATS. Let it think.",
  posting_closed: "This Posting closed with the game month.",
  already_employed: "You already have a Job. Switching needs a Notice Period, which comes later.",
  not_offered: "There is no Offer to accept.",
  no_life: "Create your Life first.",
};

async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return ERRORS[body?.error ?? ""] ?? "Something went wrong. Try again.";
}

/** What a JD asks for, in a line: "Needs DSA 2+ · Freshers welcome", or "Open to every Background". */
export function needsLine(jd: Pick<JdView, "skills" | "minTenureMonths" | "fresher">): string {
  if (jd.skills.length === 0 && jd.minTenureMonths === 0) return "No Skills needed · Open to every Background";
  const skills = jd.skills.length > 0 ? `Needs ${jd.skills.map((s) => `${s.name} ${s.minLevel}+`).join(", ")}` : "";
  const tenure = jd.minTenureMonths > 0 ? `${jd.minTenureMonths} months of Tenure` : "Freshers welcome";
  return [skills, tenure].filter(Boolean).join(" · ");
}

function Jd({ jd }: { jd: JdView }) {
  return (
    <div class="lo-jd">
      <p>
        {jd.fresher ? "" : `${jd.roleName} · `}
        {jd.title} <span class="lo-muted">({jd.fresher ? "fresher" : jd.level})</span> · CTC {formatCtc(jd.ctc)}
      </p>
      <p class="lo-muted">{needsLine(jd)}</p>
      <p class="lo-muted">{jd.blurb}</p>
    </div>
  );
}

/** This game month's Job Postings, with Apply. */
export function JobPostings() {
  const [company, setCompany] = useState("");
  // Without a Job, start on the fresher openings: the ones a new Player can actually get.
  const [track, setTrack] = useState<"all" | "fresher" | "experienced" | null>(null);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PostingsPage | null | undefined>(undefined);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void apiFetch("/api/jobs/current")
      .then(async (res) => (res.ok ? ((await res.json()) as { job: unknown }).job : null))
      .catch(() => null)
      .then((job) => setTrack((t) => t ?? (job ? "all" : "fresher")));
  }, []);

  async function load() {
    if (track === null) return;
    const params = new URLSearchParams({ page: String(page), track });
    if (company) params.set("company", company);
    const res = await apiFetch(`/api/jobs/postings?${params}`);
    if (res.ok) setData((await res.json()) as PostingsPage);
    else {
      setData(null);
      setMessage(await errorText(res));
    }
  }

  useEffect(() => {
    load();
  }, [company, page, track]);

  async function apply(postingId: string) {
    setMessage(null);
    const res = await apiFetch("/api/jobs/applications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postingId }),
    });
    setMessage(res.ok ? "Applied. The ATS decides in 3 game days." : await errorText(res));
    if (res.ok) load();
  }

  return (
    <div>
      <form class="lo-form lo-search" onSubmit={(e) => e.preventDefault()}>
        <select
          value={company}
          onChange={(e) => {
            setCompany(e.currentTarget.value);
            setPage(1);
          }}
        >
          <option value="">All Companies</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Track"
          value={track ?? "all"}
          onChange={(e) => {
            setTrack(e.currentTarget.value as "all" | "fresher" | "experienced");
            setPage(1);
          }}
        >
          <option value="all">All Postings</option>
          <option value="fresher">Fresher openings</option>
          <option value="experienced">Experienced</option>
        </select>
      </form>
      {message && <p role="status">{message}</p>}
      {data === undefined && <p>Loading…</p>}
      {data && (
        <>
          <p class="lo-muted">Job Postings for {formatMonthKey(data.month)}. New ones open every game month.</p>
          <ul class="lo-cards">
            {data.postings.map((p) => (
              <li key={p.id} class="lo-card">
                <h4>{p.companyName}</h4>
                <Jd jd={p.jd} />
                {p.youQualify && !p.applicationStatus && <p class="lo-qualify">Your CV meets this JD</p>}
                {p.applicationStatus ? (
                  <p class="lo-muted">Applied · {p.applicationStatus}</p>
                ) : (
                  <button type="button" onClick={() => apply(p.id)}>
                    Apply
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div class="lo-actions">
            <button type="button" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
              Previous
            </button>
            <span class="lo-muted">
              Page {data.page} of {data.pages}
            </span>
            <button type="button" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_LABEL: Record<ApplicationView["status"], string> = {
  pending: "Waiting on the ATS",
  rejected: "Rejected",
  offered: "Offer",
  accepted: "Accepted",
  expired: "Expired",
};

/** The Player's applications: ATS status and reason, and Accept on an Offer. */
export function MyApplications({ onJob }: { onJob: () => void }) {
  const [apps, setApps] = useState<ApplicationView[] | null | undefined>(undefined);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const res = await apiFetch("/api/jobs/applications");
    if (res.ok) setApps(((await res.json()) as { applications: ApplicationView[] }).applications);
    else {
      setApps(null);
      setMessage(await errorText(res));
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function accept(id: string) {
    setMessage(null);
    const res = await apiFetch(`/api/jobs/applications/${id}/accept`, { method: "POST" });
    if (res.ok) onJob();
    else {
      setMessage(await errorText(res));
      load();
    }
  }

  if (apps === undefined) return <p>Loading…</p>;
  return (
    <div>
      {message && <p role="status">{message}</p>}
      {apps?.length === 0 && <p class="lo-muted">No applications yet. The Jobs tab is right there.</p>}
      <ul class="lo-cards">
        {apps?.map((a) => (
          <li key={a.id} class="lo-card">
            <h4>
              {a.posting.companyName} · {a.posting.jd.title}
            </h4>
            <p class={`lo-status lo-status-${a.status}`}>{STATUS_LABEL[a.status]}</p>
            {a.status === "pending" && <p class="lo-muted">The ATS decides on {formatGameTime(a.decidesAt)}.</p>}
            {a.atsReason && <p class="lo-muted">{a.atsReason}</p>}
            {a.status === "offered" && (
              <>
                <p class="lo-muted">
                  CTC {formatCtc(a.posting.jd.ctc)}. Offer expires{" "}
                  {a.offerExpiresAt && formatGameTime(a.offerExpiresAt)}.
                </p>
                <button type="button" onClick={() => accept(a.id)}>
                  Accept Offer
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
