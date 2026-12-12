/** The recurring friends' ids, on their own so data schemas can use them without the friends' rules. */
export const FRIEND_IDS = ["bunty", "ritika", "sameer", "ramesh"] as const;
export type FriendId = (typeof FRIEND_IDS)[number];
