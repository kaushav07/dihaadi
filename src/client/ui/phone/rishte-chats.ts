import type { RishteView } from "../../net/rishte";
import type { VisibleChat } from "./content";

/**
 * WhatsUpp threads from Rishte: each wedding invite arrives as a card from the friend or cousin
 * (with the Player's answer once given), and the person they are seeing says hi and today's line.
 * Replies happen in the Rishte app.
 */
export function rishteChats(view: RishteView | null): VisibleChat[] {
  if (!view) return [];
  const chats: VisibleChat[] = view.weddings.map((w) => {
    const messages: VisibleChat["messages"] = [{ from: "them", text: w.card }];
    if (w.rsvp?.going) {
      messages.push({ from: "me", text: "Pakka aaunga! 🙏" });
      messages.push({ from: "them", text: "Yayyy! Dhol pe naachna padega, bata raha hoon pehle se 💃" });
    } else if (w.rsvp?.settled) {
      messages.push({ from: "me", text: "Sorry yaar, is baar nahi ho payega 🙏" });
      messages.push({ from: "them", text: "Koi na. Photos bhejenge, jalte rehna 😄" });
    } else {
      messages.push({ from: "them", text: "Aa rahe ho na? Rishte app mein RSVP kar do 💌" });
    }
    return {
      id: `wedding-${w.id}`,
      name: w.from,
      avatar: "💌",
      colour: "#c2185b",
      status: `Shaadi: ${w.date.day}/${w.date.month}, ${w.venue.area}`,
      messages,
    };
  });
  const m = view.dating.match;
  if (m) {
    const messages: VisibleChat["messages"] = [{ from: "them", text: m.hello }];
    if (view.dating.chat) messages.push({ from: "them", text: view.dating.chat.line });
    chats.unshift({
      id: `dating-${m.id}`,
      name: m.name,
      avatar: m.emoji,
      colour: "#e0245e",
      status: view.dating.status === "official" ? "💞" : "online",
      messages,
    });
  }
  return chats;
}
