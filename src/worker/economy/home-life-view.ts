import { realToGame } from "../../shared/clock";
import { cookLevel, DISHES, INGREDIENT_LABEL, nextLevelAt, plateCost } from "../../shared/cooking";
import { gullyOpen } from "../../shared/cricket/gully";
import { atDelhi, LEAGUE_NAME, liveMatch, matchById, matchOn, STANDS, team, upcoming } from "../../shared/cricket/ipl";
import {
  bondLabel,
  CHORE_LABEL,
  conflictOn,
  gameWeek,
  myChores,
  rota,
  TRAIT_LABEL,
} from "../../shared/economy/flatmates";
import type { EconomyState } from "../../shared/economy/state";
import { gameDaysBetween } from "../../shared/jobs/game-time";
import {
  BOOK_AHEAD_DAYS,
  DRIVING_FEE,
  LEARNER_FEE,
  LL_VALID_DAYS,
  LL_WAIT_DAYS,
  learnerStatus,
  RTOS,
  SLOT_HOURS,
} from "../../shared/rto";
import { flatDay } from "./flat-routes";

const teamName = (id: Parameters<typeof team>[0]) => team(id).name;

/** The flatmates, the kitchen, cricket and the RTO, as the phone apps show them. */
export function homeLifeView(playerId: string, state: EconomyState, now: number) {
  const t = realToGame(now);
  const week = gameWeek(t);
  const flat = state.flat;
  const today = flat && flat.answered !== flatDay(now) ? conflictOn(flat, playerId, flatDay(now)) : null;
  const live = liveMatch(t);
  const level = cookLevel(state.kitchen.xp);
  const fixture = (m: NonNullable<ReturnType<typeof matchById>>, withResult: boolean) => ({
    id: m.id,
    no: m.no,
    stage: m.stage,
    date: `${m.day}/${m.month}`,
    home: teamName(m.home),
    away: teamName(m.away),
    ground: m.ground,
    atDelhi: atDelhi(m),
    result: withResult ? m.result.line : null,
  });
  const todays = matchOn(t);
  return {
    flat: flat
      ? {
          mates: flat.mates.map((m) => ({ ...m, traitLabel: TRAIT_LABEL[m.trait], bondLabel: bondLabel(m.bond) })),
          rota: Object.entries(rota(flat, week)).map(([chore, who]) => ({
            chore,
            label: CHORE_LABEL[chore as keyof typeof CHORE_LABEL],
            who: who === "you" ? "You" : (flat.mates.find((m) => m.id === who)?.name ?? who),
            mine: who === "you",
            done: who === "you" && flat.done.includes(chore as never),
          })),
          myChores: myChores(flat, week),
          today: today
            ? {
                mate: today.mate.name,
                text: today.text,
                choices: today.choices.map(({ id, label, cost }) => ({ id, label, cost })),
              }
            : null,
        }
      : null,
    kitchen: {
      pantry: Object.entries(state.kitchen.pantry).map(([id, n]) => ({
        id,
        label: INGREDIENT_LABEL[id as keyof typeof INGREDIENT_LABEL] ?? id,
        portions: n,
      })),
      level,
      xp: state.kitchen.xp,
      nextAt: nextLevelAt(state.kitchen.xp),
      cooked: state.kitchen.cooked,
      dishes: DISHES.map((d) => ({
        id: d.id,
        name: d.name,
        emoji: d.emoji,
        minutes: d.minutes,
        bhookh: d.bhookh,
        needs: Object.entries(d.needs).map(([id, n]) => ({
          id,
          label: INGREDIENT_LABEL[id as keyof typeof INGREDIENT_LABEL],
          n,
        })),
        plate: plateCost(d, t.month),
      })),
    },
    cricket: {
      league: LEAGUE_NAME,
      gullyOpen: gullyOpen(t),
      gullyPlayedToday: state.moodEvents.gully === `${t.year}-${t.month}-${t.day}`,
      today: todays ? fixture(todays, false) : null,
      live: live ? { ...fixture(live, false), watched: state.cricket.watched.includes(live.id) } : null,
      upcoming: upcoming(t, 8).map((m) => fixture(m, false)),
      tickets: state.cricket.tickets.flatMap((x) => {
        const m = matchById(x.matchId);
        const seat = STANDS.find((s) => s.id === x.stand);
        return m && seat
          ? [{ ...fixture(m, false), stand: seat.name, attended: state.cricket.attended.includes(m.id) }]
          : [];
      }),
      stands: STANDS,
    },
    rto: {
      fees: { learner: LEARNER_FEE, driving: DRIVING_FEE },
      waitDays: LL_WAIT_DAYS,
      validDays: LL_VALID_DAYS,
      learners: state.rto.learners.map((l) => {
        const days = gameDaysBetween(l.issuedAt, now);
        return { kind: l.kind, days, status: learnerStatus(l, days), readyIn: Math.max(0, LL_WAIT_DAYS - days) };
      }),
      slot: state.rto.slot
        ? { ...state.rto.slot, rtoName: RTOS.find((r) => r.id === state.rto.slot?.rtoId)?.name ?? "RTO" }
        : null,
      attempts: state.rto.attempts,
      rtos: RTOS,
      slotHours: SLOT_HOURS,
      bookAhead: BOOK_AHEAD_DAYS,
    },
  };
}
