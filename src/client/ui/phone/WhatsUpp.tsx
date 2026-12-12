import { useEffect, useRef, useState } from "preact/hooks";
import type { PhoneLife } from "./usePhoneLife";
import { addTyped, loadTyped, saveTyped, type TypedMessages } from "./wa-replies";
import "./WhatsUpp.css";

/** Two letters or an emoji, on the chat's colour. */
function Avatar({ avatar, colour }: { avatar: string; colour: string }) {
  return (
    <span class="wa-avatar" style={{ background: colour }} aria-hidden="true">
      {avatar}
    </span>
  );
}

/**
 * WhatsUpp: Mummy, the PG owner, HR, a recruiter and the college group, each thread written to
 * react to the Life right now (pay day, rent week, being broke, where the Player is).
 */
export function WhatsUpp({ phone }: { phone: PhoneLife }) {
  const [open, setOpen] = useState<string | null>(null);
  const [typed, setTyped] = useState<TypedMessages>(loadTyped);
  const [draft, setDraft] = useState("");
  const chat = phone.chats.find((c) => c.id === open);
  const messages = chat ? [...chat.messages, ...(typed[chat.id] ?? [])] : [];
  const { markRead } = phone;
  const end = useRef<HTMLLIElement>(null);

  // Open a chat at its latest message, and keep a sent message and its reply in view.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [open, messages.length]);

  useEffect(() => {
    if (open) markRead(open);
    // Mark again if a new message shows while it is open.
  }, [open, chat?.messages.length]);

  function send(e: Event) {
    e.preventDefault();
    if (!chat || !draft.trim()) return;
    const next = addTyped(typed, chat.id, draft);
    setTyped(next);
    saveTyped(next);
    setDraft("");
  }

  if (chat) {
    return (
      <div class="wa-thread">
        <button type="button" class="wa-thread-head" onClick={() => setOpen(null)}>
          <span class="wa-back">‹</span>
          <Avatar avatar={chat.avatar} colour={chat.colour} />
          <span>
            <strong>{chat.name}</strong>
            <small>{chat.status}</small>
          </span>
        </button>
        <ol class="wa-messages">
          {messages.map((m, i) => (
            <li key={i} class={`wa-bubble wa-${m.from}`} style={{ animationDelay: `${Math.min(i, 12) * 70}ms` }}>
              {m.text}
              <span class="wa-ticks" aria-hidden="true">
                {m.from === "me" ? "✓✓" : ""}
              </span>
            </li>
          ))}
          <li ref={end} class="wa-end" aria-hidden="true" />
        </ol>
        <form class="wa-compose" onSubmit={send}>
          <input
            class="wa-input"
            type="text"
            placeholder="Type a message…"
            maxLength={300}
            value={draft}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            aria-label={`Message ${chat.name}`}
          />
          <button type="submit" class="wa-send" disabled={!draft.trim()} aria-label="Send">
            ➤
          </button>
        </form>
      </div>
    );
  }

  return (
    <ul class="wa-list">
      {phone.chats.map((c, i) => {
        const last = (typed[c.id] ?? []).at(-1) ?? c.messages.at(-1);
        const unread = phone.unread.has(c.id);
        return (
          <li key={c.id} style={{ animationDelay: `${i * 60}ms` }}>
            <button type="button" class="wa-row" onClick={() => setOpen(c.id)}>
              <Avatar avatar={c.avatar} colour={c.colour} />
              <span class="wa-row-text">
                <strong>{c.name}</strong>
                <small>
                  {last?.from === "me" ? "You: " : ""}
                  {last?.text}
                </small>
              </span>
              {unread && <span class="wa-unread">1</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
