import { Hono } from "hono";
import { z } from "zod";
import {
  achievements,
  computeTenure,
  defaultHeadline,
  headlineTemplates,
  renderHeadline,
  templateSlots,
} from "../../shared/linkedout";
import { skills } from "../../shared/skills";
import { BADGES, badgeById, badgeClaimId } from "../../shared/social/collections";
import { requirePlayer, type SessionDeps } from "../auth/require-player";
import { collectionStore } from "../collections/store";
import { jobView } from "../jobs/routes";
import { jobsStore } from "../jobs/store";
import { dmRoutes } from "./dm-routes";
import { networkRoutes } from "./network-routes";
import { networkStore } from "./network-store";
import { postRoutes } from "./post-routes";
import { ritualRoutes } from "./ritual-routes";
import { ritualStore } from "./ritual-store";
import { scriptedInfo, scriptedStore } from "./scripted-store";
import { asciiLower, linkedoutStore, SEARCH_PAGE_SIZE } from "./store";

const SetHeadlineBody = z.object({
  templateId: z.string(),
  values: z.record(z.string(), z.string()),
});

/** A badge id from Dilli Diary, or null to show none. */
const SetTitleBody = z.object({ badgeId: z.string().min(1).max(80).nullable() });

const SearchQuery = z
  .object({
    q: z.string().trim().min(1).max(40).optional(),
    /** Only Players whose current Job is at this Company. */
    company: z.string().min(1).max(40).optional(),
    /** A cursor from a previous page's `nextCursor`. */
    after: z.string().max(200).optional(),
  })
  .refine((q) => q.q !== undefined || q.company !== undefined);

const Cursor = z.tuple([z.string(), z.string()]);

function parseCursor(raw: string) {
  try {
    return Cursor.safeParse(JSON.parse(raw));
  } catch {
    return { success: false as const };
  }
}

/** LinkedOut: the signed-in Player's profile (CV), other Players' profiles, and name search. */
export function linkedoutRoutes(deps: SessionDeps & { newId: () => string }) {
  const app = new Hono<{ Bindings: Env; Variables: { playerId: string } }>();
  app.use(requirePlayer(deps));

  async function profileView(c: { env: Env }, playerId: string, viewerId?: string) {
    const db = deps.db(c.env);
    const [parts, job, stints] = await Promise.all([
      linkedoutStore(db).getProfile(playerId),
      jobsStore(db).currentJob(playerId),
      jobsStore(db).stints(playerId),
    ]);
    const own = !viewerId || viewerId === playerId;
    if (!parts) return null;
    const network = networkStore(deps.db(c.env));
    const counts = await network.counts(playerId);
    // How the viewer stands with this Player; null on your own profile.
    const relationship =
      viewerId && viewerId !== playerId
        ? {
            connection: await network.connectionState(viewerId, playerId),
            following: await network.isFollowing(viewerId, playerId),
          }
        : null;
    // Endorsement counts per Skill; `endorsedByMe` only means something on someone else's profile.
    const rituals = ritualStore(db);
    const [endorsementCounts, openToWork, mine] = await Promise.all([
      rituals.endorsementCounts(playerId),
      rituals.isOpenToWork(playerId),
      viewerId && viewerId !== playerId ? rituals.endorsedBy(viewerId, playerId) : new Set<string>(),
    ]);
    const choice = parts.headline;
    const collections = collectionStore(db);
    const [titleId, claims] = await Promise.all([
      collections.headlineTitle(playerId),
      own ? collections.claims(playerId) : new Set<string>(),
    ]);
    const titleBadge = titleId ? badgeById(titleId) : undefined;
    return {
      id: parts.player.id,
      counts,
      relationship,
      // Shown as a badge. HR will filter on it too once the HR Role exists.
      openToWork,
      name: parts.player.name,
      avatarUrl: parts.player.avatarUrl,
      headline: {
        text:
          (choice && renderHeadline(choice)) ??
          defaultHeadline(job ? { title: job.title, companyName: jobView(job, false).companyName } : null),
        templateId: choice?.templateId ?? null,
        values: choice?.values ?? {},
      },
      /** The badge title from Dilli Diary shown beside the headline, or null. */
      title: titleBadge ? { badgeId: titleBadge.id, text: titleBadge.title } : null,
      /** Own profile only: every badge title the Player has earned and can choose. */
      titles: own
        ? BADGES.filter((b) => claims.has(badgeClaimId(b.id))).map((b) => ({ badgeId: b.id, text: b.title }))
        : undefined,
      /** Set for a Scripted Character, so the world stays honest about who is real. */
      scripted: scriptedInfo(parts.player.id),
      currentJob: job ? jobView(job, own) : null,
      tenure: computeTenure(stints, deps.now()),
      skills: skills
        .filter((s) => parts.skills[s.id] !== undefined)
        .map((s) => ({
          id: s.id,
          name: s.name,
          level: parts.skills[s.id] as number,
          maxLevel: s.maxLevel,
          endorsements: endorsementCounts[s.id] ?? 0,
          endorsedByMe: mine.has(s.id),
        }))
        .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)),
      achievements: parts.achievements.flatMap((a) => {
        const def = achievements.find((d) => d.id === a.achievementId);
        return def ? [{ id: def.id, name: def.name, description: def.description, earnedAt: a.earnedAt }] : [];
      }),
    };
  }

  app.route("/", networkRoutes(deps));
  app.route("/", ritualRoutes(deps));
  app.route("/messages", dmRoutes(deps));
  app.route("/", postRoutes(deps));

  /** Scripted Characters to connect with, the Player's own Company first. */
  app.get("/suggestions", async (c) => {
    const me = c.get("playerId");
    const db = deps.db(c.env);
    const job = await jobsStore(db).currentJob(me);
    return c.json({ items: await scriptedStore(db).suggest(me, job?.companyId ?? null) });
  });

  app.get("/me", async (c) => {
    const view = await profileView(c, c.get("playerId"));
    return view ? c.json(view) : c.json({ error: "not_found" }, 404);
  });

  app.patch("/me", async (c) => {
    const body = SetHeadlineBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const template = headlineTemplates.find((t) => t.id === body.data.templateId);
    if (!template) return c.json({ error: "unknown_template" }, 400);
    // Keep only the slots this template uses.
    const values = Object.fromEntries(
      templateSlots(template).flatMap((slot) => {
        const value = body.data.values[slot];
        return value === undefined ? [] : [[slot, value]];
      }),
    );
    const choice = { templateId: template.id, values };
    if (renderHeadline(choice) === null) return c.json({ error: "invalid_headline" }, 400);

    const playerId = c.get("playerId");
    await linkedoutStore(deps.db(c.env)).setHeadline(playerId, choice, new Date(deps.now()));
    const view = await profileView(c, playerId);
    return view ? c.json(view) : c.json({ error: "not_found" }, 404);
  });

  /** Choose which earned badge title to show on the profile (null for none). */
  app.put("/me/title", async (c) => {
    const body = SetTitleBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "invalid_body" }, 400);
    const db = deps.db(c.env);
    const playerId = c.get("playerId");
    const store = collectionStore(db);
    const { badgeId } = body.data;
    if (badgeId !== null) {
      if (!badgeById(badgeId)) return c.json({ error: "unknown_badge" }, 404);
      if (!(await store.claims(playerId)).has(badgeClaimId(badgeId))) return c.json({ error: "not_earned" }, 409);
    }
    await store.setHeadlineTitle(playerId, badgeId, deps.now());
    const view = await profileView(c, playerId);
    return view ? c.json(view) : c.json({ error: "not_found" }, 404);
  });

  // Search is by name only for now. Seam for #17: once Companies and Jobs exist, accept a
  // `company` query parameter and intersect it with the Players who work (or worked) there.
  app.get("/search", async (c) => {
    const query = SearchQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: "invalid_query" }, 400);
    let after: { lowerName: string; id: string } | undefined;
    if (query.data.after !== undefined) {
      const cursor = parseCursor(query.data.after);
      if (!cursor.success) return c.json({ error: "invalid_cursor" }, 400);
      after = { lowerName: cursor.data[0], id: cursor.data[1] };
    }

    const rows = await linkedoutStore(deps.db(c.env)).searchByName(query.data.q ?? "", after, query.data.company);
    const hits = rows.slice(0, SEARCH_PAGE_SIZE);
    const last = hits.at(-1);
    const nextCursor = rows.length > SEARCH_PAGE_SIZE && last ? JSON.stringify([asciiLower(last.name), last.id]) : null;
    const open = await ritualStore(deps.db(c.env)).openToWorkAmong(hits.map((h) => h.id));
    return c.json({ players: hits.map((h) => ({ ...h, openToWork: open.has(h.id) })), nextCursor });
  });

  app.get("/players/:id", async (c) => {
    const me = c.get("playerId");
    const view = await profileView(c, c.req.param("id"), me);
    // Record who looked: one row per viewer and day at most, never for your own profile.
    if (view && view.id !== me) await ritualStore(deps.db(c.env)).recordView(me, view.id, new Date(deps.now()));
    return view ? c.json(view) : c.json({ error: "not_found" }, 404);
  });

  return app;
}
