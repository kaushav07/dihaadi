import { FRIENDS, type FriendId, LEVEL_NAMES, levelOf, lineBand } from "./friends";
import { LOAN_ASK, LOAN_DECLINED, LOAN_FRIEND, LOAN_RETURN, type Loan, loanExcuse, loanOffered } from "./loan";
import { type Plan, type PlanStatus, SKIP_MESSAGE, SKIP_REPLY } from "./plans";

/** One friend's thread on the phone, worked out from the Friendship state (nothing is stored). */
export type FriendThread = {
  friendId: FriendId;
  name: string;
  avatar: string;
  colour: string;
  status: string;
  messages: { from: "them" | "me"; text: string }[];
};

const HELLO: Record<FriendId, string> = {
  bunty: "Bhai main Bunty, bagal wale {home} se. Tera charger mere paas hai, FYI. Raat ko {area} mein milte hain.",
  ritika: "Hi! Ritika here, same team. Welcome to the chaos. Chai break pe milo, survival tips dungi.",
  sameer: "Oye! Sameer bol raha hoon, college wala. Noida aaya toh bata, shaam ko milte hain.",
  ramesh: "Namaste ji, Ramesh. Gali ke kone wali tapri. Chai garam hai, aa jaiye.",
};

/** Something each friend sends on a day, by level band; picked by the day. */
const DAILY: Record<FriendId, readonly [readonly string[], readonly string[], readonly string[]]> = {
  bunty: [
    [
      "Bhai doodh khatam. Main nahi laaya. Tu bhi mat laana, dekhte hain kaun pehle tootega.",
      "Tera geyser on kar diya hai. Mere liye.",
    ],
    ["{aunty} ne aaj rajma banaya. Jaldi aa warna main kha jaunga.", "Bhai tera towel use kar liya. Emergency thi."],
    [
      "Tu kab aayega? Ludo king pe 1v1, haarne wala bartan dhoyega.",
      "Bhai tu sach mein best padosi hai. Ab bata, Maggi kab bana raha hai?",
    ],
  ],
  ritika: [
    [
      "Standup 10 baje hai, 10:20 tak shuru hoga. Indian Standard Time.",
      "Canteen mein aaj kadhi chawal. Risky. I'm in.",
    ],
    [
      "Manager ne 'per my last email' likha. War declared.",
      "Chai break 4 baje? Main meeting decline karke aa rahi hoon.",
    ],
    [
      "Tumhare bina standup boring hai. Aaj bhi 'no blockers' bolna, I'll back you.",
      "HR ne 'fun Friday' rakha hai. Bachao.",
    ],
  ],
  sameer: [
    [
      "Bhai college group pe koi 'Good Morning' bhejna band karwao.",
      "Noida mein aaj mausam mast hai. Shaam ko chhat pe chai?",
    ],
    [
      "Sector 18 mein naya shawarma wala khula hai. Mission?",
      "Yaar 'hustle culture' pe LinkedOut post likh raha hoon. Like kar dena.",
    ],
    [
      "Tu yaad hai hostel mein raat 3 baje Maggi? Woh din. Aaj shaam milein?",
      "Jigar, tera promotion kab? Party pending hai.",
    ],
  ],
  ramesh: [
    ["Aaj adrak taaza aayi hai ji.", "Barish ke mausam mein pakode bhi milenge, bata dena."],
    ["Kal aap nahi aaye. Chai thandi ho gayi intezaar mein.", "Aapke office wale bhai bhi aaye the, aapka naam liya."],
    [
      "Aapki wali chai bana ke rakhi hai. Kam cheeni, adrak zyada.",
      "Beta, khaana time pe khaya karo. Chai se pet nahi bharta.",
    ],
  ],
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type InboxInput = {
  points: Partial<Record<FriendId, number>>;
  /** This weekend's plans, with the Player's answer if any. */
  plans: (Plan & { status: PlanStatus })[];
  loan: Loan | null;
  dayKey: string;
};

/** Every friend's thread right now. */
export function friendInbox(input: InboxInput): FriendThread[] {
  return FRIENDS.map((f) => {
    const points = input.points[f.id] ?? 0;
    const level = levelOf(points);
    const messages: FriendThread["messages"] = [{ from: "them", text: HELLO[f.id] }];
    if (points > 0) {
      const pool = DAILY[f.id][lineBand(level)];
      messages.push({ from: "them", text: pool[hash(`${f.id}:${input.dayKey}`) % pool.length] as string });
    }
    for (const plan of input.plans) {
      if (plan.friend !== f.id) continue;
      messages.push({ from: "them", text: plan.ask });
      if (plan.status === "skipped") {
        messages.push({ from: "me", text: SKIP_MESSAGE });
        messages.push({ from: "them", text: SKIP_REPLY.none });
        continue;
      }
      if (plan.status !== "none") messages.push({ from: "me", text: `Done! ${plan.placeName} pe milte hain.` });
      if (plan.status === "done") messages.push({ from: "them", text: plan.arrive });
    }
    if (f.id === LOAN_FRIEND) {
      const loan = input.loan;
      if (loanOffered(level, loan) || loan) messages.push({ from: "them", text: LOAN_ASK });
      if (loan?.status === "declined") {
        messages.push({ from: "me", text: "Sorry bhai, abhi tight hai." });
        messages.push({ from: "them", text: LOAN_DECLINED });
      } else if (loan) {
        messages.push({ from: "me", text: "Bhej diya ₹500. Monday. Yaad rakhna." });
        for (let i = 0; i < loan.reminders; i++) {
          messages.push({ from: "me", text: "Bhai woh ₹500?" });
          messages.push({ from: "them", text: loanExcuse(i) });
        }
        if (loan.status === "returned") messages.push({ from: "them", text: LOAN_RETURN });
      }
    }
    return {
      friendId: f.id,
      name: f.name,
      avatar: f.avatar,
      colour: f.colour,
      status: `${f.role} · ${LEVEL_NAMES[level]}`,
      messages,
    };
  });
}
