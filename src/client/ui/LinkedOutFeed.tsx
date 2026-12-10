import { useEffect, useState } from "preact/hooks";
import { headlineSlots, postTemplates, reactions, renderPost, templateSlots } from "../../shared/linkedout";
import { apiFetch } from "../api";
import { burst } from "../juice";
import { toast } from "../toasts";

type PostItem = {
  id: string;
  author: { id: string; name: string; avatarUrl: string | null };
  text: string;
  own: boolean;
  createdAt: number;
  reactions: { counts: Record<string, number>; mine: string | null };
  /** Written by a Scripted Character: it cannot be reacted to. */
  scripted?: boolean;
};
type PostPage = { items: PostItem[]; nextCursor: string | null };

const SLOT_LABELS: Record<string, string> = {
  "hot-take": "hot take",
  "chai-type": "chai",
  college: "college",
};

/** The Feed tab: write a Post from a template, then read your feed. */
export function Feed({ onOpen }: { onOpen: (id: string) => void }) {
  // Bumped after posting so the list reloads.
  const [version, setVersion] = useState(0);
  return (
    <div>
      <Composer onPosted={() => setVersion(version + 1)} />
      <PostList
        url="/api/linkedout/feed"
        version={version}
        onOpen={onOpen}
        empty="Nothing yet. Connect with people or Follow them."
      />
    </div>
  );
}

/** Pick a template and an option for each slot; the preview shows the finished Post. No free text. */
function Composer({ onPosted }: { onPosted: () => void }) {
  const [templateId, setTemplateId] = useState(postTemplates[0]?.id ?? "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const template = postTemplates.find((t) => t.id === templateId);
  const slots = template ? templateSlots(template) : [];
  /** The chosen option for a slot, falling back to the first so every dropdown shows a real value. */
  const chosen = (slot: string) => values[slot] ?? headlineSlots[slot]?.[0]?.id ?? "";
  const choice = Object.fromEntries(slots.map((s) => [s, chosen(s)]));
  const preview = renderPost({ templateId, values: choice });

  async function submit(e: Event) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await apiFetch("/api/linkedout/posts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ templateId, values: choice }),
    });
    setBusy(false);
    if (res.ok) {
      burst({ x: innerWidth / 2, y: innerHeight / 2 }, 18, ["#2f8cff", "#fff6e0", "#ffb703"]);
      toast("Posted! Thought leadership delivered.", "blue", "in");
      onPosted();
      return;
    }
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    setError(
      body?.error === "daily_post_limit"
        ? "That is enough thought leadership for one day. Try again tomorrow."
        : "Could not post. Try again.",
    );
  }

  return (
    <form class="lo-form lo-composer" onSubmit={submit}>
      <label>
        Start a post
        <select value={templateId} onChange={(e) => setTemplateId(e.currentTarget.value)}>
          {postTemplates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.text.replace(/\{[a-z0-9-]+\}/g, "…")}
            </option>
          ))}
        </select>
      </label>
      {slots.map((slot) => (
        <label key={slot}>
          {SLOT_LABELS[slot] ?? slot}
          <select value={chosen(slot)} onChange={(e) => setValues({ ...values, [slot]: e.currentTarget.value })}>
            {headlineSlots[slot]?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <p class="lo-preview" aria-live="polite">
        {preview}
      </p>
      {error && <p role="alert">{error}</p>}
      <div class="lo-actions">
        <button type="submit" disabled={busy}>
          Post
        </button>
      </div>
    </form>
  );
}

/** A Player's posts, for their profile. */
export function ProfilePosts({ playerId, onOpen }: { playerId: string; onOpen: (id: string) => void }) {
  return (
    <section>
      <h4>Posts</h4>
      <PostList url={`/api/linkedout/players/${playerId}/posts`} version={0} onOpen={onOpen} empty="No posts yet." />
    </section>
  );
}

function PostList(props: { url: string; version: number; onOpen: (id: string) => void; empty: string }) {
  const [items, setItems] = useState<PostItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(after?: string) {
    setError(null);
    const res = await apiFetch(after ? `${props.url}?after=${encodeURIComponent(after)}` : props.url);
    if (!res.ok) {
      setError("Could not load posts.");
      return;
    }
    const body = (await res.json()) as PostPage;
    setItems(after ? [...(items ?? []), ...body.items] : body.items);
    setNext(body.nextCursor);
  }

  useEffect(() => {
    setItems(null);
    load();
  }, [props.url, props.version]);

  const replace = (id: string, post: PostItem | null) =>
    setItems((items ?? []).flatMap((p) => (p.id !== id ? [p] : post ? [post] : [])));

  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p class="lo-muted">{props.empty}</p>}
      {items?.map((p) => (
        <PostCard key={p.id} post={p} onOpen={props.onOpen} onChange={(next) => replace(p.id, next)} />
      ))}
      {next && (
        <button type="button" onClick={() => load(next)}>
          Load more
        </button>
      )}
    </div>
  );
}

function PostCard(props: { post: PostItem; onOpen: (id: string) => void; onChange: (post: PostItem | null) => void }) {
  const { post } = props;
  const [error, setError] = useState<string | null>(null);

  async function react(kind: string) {
    setError(null);
    const anchor = document.activeElement;
    const same = post.reactions.mine === kind;
    const res = await apiFetch(`/api/linkedout/posts/${post.id}/reaction`, {
      method: same ? "DELETE" : "PUT",
      ...(same ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) }),
    });
    if (!res.ok) {
      setError("That did not work. Try again.");
      return;
    }
    if (!same && anchor) burst(anchor, 8, ["#2f8cff", "#fff6e0", "#ffb703"]);
    props.onChange({ ...post, reactions: (await res.json()) as PostItem["reactions"] });
  }

  async function remove() {
    setError(null);
    const res = await apiFetch(`/api/linkedout/posts/${post.id}`, { method: "DELETE" });
    if (res.ok) props.onChange(null);
    else setError("Could not delete. Try again.");
  }

  return (
    <article class="lo-post">
      <header>
        <button type="button" class="lo-link" onClick={() => props.onOpen(post.author.id)}>
          {post.author.name}
        </button>{" "}
        {post.scripted && (
          <span class="lo-scripted" title="A Scripted Character: a game-controlled person, not a real Player">
            Scripted
          </span>
        )}{" "}
        <span class="lo-muted">{new Date(post.createdAt).toLocaleString()}</span>
      </header>
      <p>{post.text}</p>
      <div class="lo-reactions">
        {!post.scripted &&
          reactions.map((r) => (
            <button type="button" key={r.id} aria-pressed={post.reactions.mine === r.id} onClick={() => react(r.id)}>
              {r.label}
              {post.reactions.counts[r.id] ? ` ${post.reactions.counts[r.id]}` : ""}
            </button>
          ))}
        {post.own && (
          <button type="button" class="lo-delete" onClick={remove}>
            Delete
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
