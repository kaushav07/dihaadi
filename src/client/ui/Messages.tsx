import { useEffect, useState } from "preact/hooks";
import { dmSlots, dmTemplateSlots, dmTemplates } from "../../shared/linkedout";
import { apiFetch } from "../api";
import "./Messages.css";

type InboxItem = {
  playerId: string;
  name: string;
  unread: boolean;
  lastMessage: { mine: boolean; text: string | null };
};
type Message = { id: string; mine: boolean; text: string | null; createdAt: number };
type Person = { id: string; name: string };
type Paged<T> = { items: T[]; nextCursor: string | null };

type View = { kind: "inbox" } | { kind: "pick" } | { kind: "thread"; id: string; name: string; unread: boolean };

/**
 * The unread count for the badge. Fetched once when the laptop opens, never on a timer
 * (docs/free-tier-budget.md); the Messages tab corrects it as the Player reads.
 */
export function useUnreadCount(): [number, (n: number) => void] {
  const [count, setCount] = useState(0);
  useEffect(() => {
    apiFetch("/api/linkedout/messages/unread-count")
      .then((r) => (r.ok ? (r.json() as Promise<{ count: number }>) : null))
      .then((b) => b && setCount(b.count))
      .catch(() => {});
  }, []);
  return [count, setCount];
}

/** The Messages tab: your inbox, a thread, and a template composer. */
export function Messages({ unread, onUnread }: { unread: number; onUnread: (n: number) => void }) {
  const [view, setView] = useState<View>({ kind: "inbox" });
  if (view.kind === "pick") {
    return <Picker onPick={(p) => setView({ kind: "thread", id: p.id, name: p.name, unread: false })} />;
  }
  if (view.kind === "thread") {
    return (
      <Thread
        key={view.id}
        id={view.id}
        name={view.name}
        wasUnread={view.unread}
        onRead={() => onUnread(Math.max(0, unread - 1))}
        onBack={() => setView({ kind: "inbox" })}
      />
    );
  }
  return (
    <Inbox
      onNew={() => setView({ kind: "pick" })}
      onOpen={(i) => setView({ kind: "thread", id: i.playerId, name: i.name, unread: i.unread })}
      onUnread={onUnread}
    />
  );
}

function Inbox(props: { onNew: () => void; onOpen: (i: InboxItem) => void; onUnread: (n: number) => void }) {
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(after?: string) {
    setError(null);
    const base = "/api/linkedout/messages";
    const res = await apiFetch(after ? `${base}?after=${encodeURIComponent(after)}` : base);
    if (!res.ok) {
      setError("Could not load your messages.");
      return;
    }
    const body = (await res.json()) as Paged<InboxItem>;
    const all = after ? [...(items ?? []), ...body.items] : body.items;
    setItems(all);
    setNext(body.nextCursor);
    // Opening the inbox is a fresh look: refresh the badge from this first page.
    if (!after && !body.nextCursor) props.onUnread(all.filter((i) => i.unread).length);
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <div class="lo-actions">
        <button type="button" onClick={props.onNew}>
          New message
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p class="lo-muted">No messages yet. Say hi, hope you're doing well.</p>}
      <ul class="lo-inbox">
        {items?.map((i) => (
          <li key={i.playerId}>
            <button type="button" class="lo-inbox-row" onClick={() => props.onOpen(i)}>
              <span class={i.unread ? "lo-inbox-unread" : undefined}>
                {i.unread ? "● " : ""}
                {i.name}
              </span>
              <span class="lo-inbox-preview">
                {i.lastMessage.mine ? "You: " : ""}
                {i.lastMessage.text}
              </span>
            </button>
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

/** Only Connections can be messaged, so the list to start a chat from is your Connections. */
function Picker({ onPick }: { onPick: (p: Person) => void }) {
  const [items, setItems] = useState<Person[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(after?: string) {
    setError(null);
    const base = "/api/linkedout/connections";
    const res = await apiFetch(after ? `${base}?after=${encodeURIComponent(after)}` : base);
    if (!res.ok) {
      setError("Could not load your connections.");
      return;
    }
    const body = (await res.json()) as Paged<Person>;
    setItems(after ? [...(items ?? []), ...body.items] : body.items);
    setNext(body.nextCursor);
  }

  useEffect(() => {
    load();
  }, []);

  return (
    <div>
      <h4>Message a connection</h4>
      {error && <p role="alert">{error}</p>}
      {items && items.length === 0 && <p class="lo-muted">No connections yet. Only connections can message.</p>}
      <ul class="lo-list">
        {items?.map((p) => (
          <li key={p.id}>
            <button type="button" class="lo-link" onClick={() => onPick(p)}>
              {p.name}
            </button>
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

function Thread(props: { id: string; name: string; wasUnread: boolean; onRead: () => void; onBack: () => void }) {
  // Newest first, as the API returns them; shown oldest first.
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/linkedout/messages/${props.id}`;

  async function load(after?: string) {
    setError(null);
    const res = await apiFetch(after ? `${base}?after=${encodeURIComponent(after)}` : base);
    if (!res.ok) {
      setError("Could not load this conversation.");
      return;
    }
    const body = (await res.json()) as Paged<Message>;
    setMessages(after ? [...(messages ?? []), ...body.items] : body.items);
    setNext(body.nextCursor);
  }

  useEffect(() => {
    load();
    // Only ask the server to mark it read when the inbox said there was something new.
    if (props.wasUnread) {
      apiFetch(`${base}/read`, { method: "POST" })
        .then((r) => r.ok && props.onRead())
        .catch(() => {});
    }
  }, []);

  return (
    <div>
      <div class="lo-actions">
        <button type="button" onClick={props.onBack}>
          Back
        </button>
        <h4>{props.name}</h4>
      </div>
      {error && <p role="alert">{error}</p>}
      {next && (
        <button type="button" onClick={() => load(next)}>
          Load earlier
        </button>
      )}
      <div class="lo-thread">
        {messages && messages.length === 0 && <p class="lo-muted">Nothing yet. Pick an opener below.</p>}
        {messages
          ?.slice()
          .reverse()
          .map((m) => (
            <div key={m.id} class={m.mine ? "lo-msg lo-msg-mine" : "lo-msg"}>
              {m.text}
            </div>
          ))}
      </div>
      <Composer
        url={base}
        hasMessages={(messages?.length ?? 0) > 0}
        onSent={(m) => setMessages([m, ...(messages ?? [])])}
      />
    </div>
  );
}

const ERRORS: Record<string, string> = {
  not_connected: "You can only message your connections.",
  too_many_messages: "That is enough networking for today. Try again tomorrow.",
};

/** Pick a template and an option per slot; there is no free-text box. */
function Composer(props: { url: string; hasMessages: boolean; onSent: (m: Message) => void }) {
  // Offer openers until there is a conversation, replies after, but allow any.
  const preferred = dmTemplates.filter((t) => t.kind === (props.hasMessages ? "reply" : "opener"));
  const [templateId, setTemplateId] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const template = dmTemplates.find((t) => t.id === templateId) ?? preferred[0] ?? dmTemplates[0];
  const slots = template ? dmTemplateSlots(template) : [];
  const chosen = (slot: string) => values[slot] ?? dmSlots[slot]?.[0]?.id ?? "";

  async function send(e: Event) {
    e.preventDefault();
    if (!template || sending) return;
    setError(null);
    setSending(true);
    const res = await apiFetch(props.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ templateId: template.id, values: Object.fromEntries(slots.map((s) => [s, chosen(s)])) }),
    }).catch(() => null);
    setSending(false);
    if (res?.ok) {
      props.onSent((await res.json()) as Message);
      return;
    }
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    setError(ERRORS[body?.error ?? ""] ?? "That did not send. Try again.");
  }

  return (
    <form class="lo-form" onSubmit={send}>
      <label>
        Message
        <select value={template?.id ?? ""} onChange={(e) => setTemplateId(e.currentTarget.value)}>
          {[...preferred, ...dmTemplates.filter((t) => !preferred.includes(t))].map((t) => (
            <option key={t.id} value={t.id}>
              {t.text}
            </option>
          ))}
        </select>
      </label>
      {slots.map((slot) => (
        <label key={slot}>
          {slot.replace("-", " ")}
          <select value={chosen(slot)} onChange={(e) => setValues({ ...values, [slot]: e.currentTarget.value })}>
            {dmSlots[slot]?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={sending}>
        Send
      </button>
    </form>
  );
}
