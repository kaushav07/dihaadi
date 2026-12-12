import { useEffect, useState } from "preact/hooks";
import { daysInMonth, realToGame } from "../../../shared/clock";
import { roomRent } from "../../../shared/payroll";
import type { FriendThread } from "../../../shared/social/inbox";
import { homeOf } from "../../../shared/social/story";
import { HOME, type Place } from "../../../shared/travel";
import { hourOf } from "../../../shared/world/hours";
import { apiFetch } from "../../api";
import type { Bridge } from "../../bridge";
import { useEconomy } from "../../economy-state";
import { placeName, STATION_SUFFIX } from "../../game/places";
import { fetchLocation } from "../../net/api";
import { fetchRishte, type RishteView } from "../../net/rishte";
import { fetchFriends } from "../../net/social";
import type { Life } from "../LifePanel";
import { type ChatContext, lastMessageKey, type VisibleChat, visibleChats, whatsupp } from "./content";
import { rishteChats } from "./rishte-chats";

const SEEN_KEY = "dihaadi.whatsupp.seen";

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function writeSeen(seen: Set<string>): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-100)));
  } catch {
    // Private mode: chats just stay unread for this visit.
  }
}

type Facts = { company: string | null; inHand: number | null; place: Place | null; rent: number | null };

/**
 * What the phone's chats react to (the Job, the latest payslip, where the Player is, the World
 * Clock), reloaded when the Life changes and every game hour or so, plus which chats have
 * something unread.
 */
export function usePhoneLife(bridge: Bridge, life: Life, name: string) {
  const [facts, setFacts] = useState<Facts>({ company: null, inHand: null, place: null, rent: null });
  const [now, setNow] = useState(() => Date.now());
  const [seen, setSeen] = useState(readSeen);
  const [friendThreads, setFriendThreads] = useState<FriendThread[]>([]);
  const [rishte, setRishte] = useState<RishteView | null>(null);
  const economy = useEconomy();

  useEffect(() => {
    let live = true;
    const load = async () => {
      const [job, pay, where] = await Promise.all([
        apiFetch("/api/jobs/current").then((r) => (r.ok ? r.json() : null)) as Promise<{
          job: { companyName: string } | null;
        } | null>,
        apiFetch("/api/pay").then((r) => (r.ok ? r.json() : null)) as Promise<{
          payslips: { inHand: number }[];
          rent: number;
        } | null>,
        fetchLocation(),
      ]);
      const [friends, invites] = await Promise.all([fetchFriends().catch(() => null), fetchRishte()]);
      if (!live) return;
      if (friends) setFriendThreads(friends.threads);
      setRishte(invites);
      const paid = pay?.payslips.find((p) => p.inHand > 0);
      setFacts({
        company: job?.job?.companyName ?? null,
        inHand: paid?.inHand ?? null,
        place: where?.location.place ?? HOME,
        rent: pay?.rent ?? null,
      });
      setNow(Date.now());
    };
    void load().catch(() => {});
    // Five reads a poll: skip it while the tab is hidden and catch up when the Player looks again.
    let missed = false;
    const id = setInterval(() => {
      if (document.hidden) missed = true;
      else void load().catch(() => {});
    }, 120_000);
    const onVisible = () => {
      if (document.hidden || !missed) return;
      missed = false;
      void load().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    const off = bridge.on("life:changed", () => void load().catch(() => {}));
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      off();
    };
  }, [bridge]);

  const t = realToGame(now);
  const place = facts.place ?? HOME;
  const ctx: ChatContext = {
    name,
    company: facts.company,
    place: placeName(place, life.areaId).replace(STATION_SUFFIX, ""),
    atHome: place.kind === "home",
    balance: life.bankBalance,
    // The rent actually paid: the Ghar lease once the Player has moved, else the single room's.
    rent: economy?.home.lease?.rent ?? facts.rent ?? roomRent(life.cityId),
    home: homeOf(life, economy?.home.lease),
    inHand: facts.inHand,
    hour: hourOf(t),
    day: t.day,
    daysInMonth: daysInMonth(t.year, t.month),
  };
  // Friends who have something to say come first, then the scripted chats.
  const friendChats: VisibleChat[] = friendThreads
    .filter((f) => f.messages.length > 1)
    .map((f) => ({ id: `friend-${f.friendId}`, ...f }));
  // Wedding invites and the person the Player is seeing come in on WhatsUpp too.
  const chats = [...rishteChats(rishte), ...friendChats, ...visibleChats(whatsupp.chats, ctx)];
  const unread = chats.filter((c) => c.messages.at(-1)?.from === "them" && !seen.has(lastMessageKey(c)));

  const markRead = (chatId: string) => {
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return;
    const next = new Set(seen).add(lastMessageKey(chat));
    setSeen(next);
    writeSeen(next);
  };

  return { ctx, chats, unread: new Set(unread.map((c) => c.id)), markRead };
}

export type PhoneLife = ReturnType<typeof usePhoneLife>;
