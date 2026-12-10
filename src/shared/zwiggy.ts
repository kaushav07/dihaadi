import data from "../../data/phone/zwiggy.json";
import { type ZwiggyItem, zwiggyMenuSchema } from "./schema/phone";

/** The Zwiggy menu, validated. Throws at load if the data is invalid. */
export const zwiggyMenu = zwiggyMenuSchema.parse(data);

export function zwiggyItem(id: string): ZwiggyItem | undefined {
  return zwiggyMenu.items.find((item) => item.id === id);
}

/** An order as the API returns it. Times are real UTC milliseconds worked out with the World Clock. */
export type FoodOrder = {
  itemId: string;
  price: number;
  orderedAt: number;
  deliversAt: number;
};

/** True once the World Clock has reached the delivery. */
export function isDelivered(order: Pick<FoodOrder, "deliversAt">, now: number): boolean {
  return now >= order.deliversAt;
}
