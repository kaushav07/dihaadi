/**
 * Session tokens: a random token lives only in the Player's cookie; D1 stores
 * its SHA-256 hash. Sessions last 30 days and slide forward while in use.
 */

export const SESSION_COOKIE = "dihaadi_session";

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
/** Extend a session only once it is past half its life, so most requests write nothing to D1. */
export const SESSION_REFRESH_BELOW_MS = 15 * DAY_MS;

/** 32 random bytes, base64url-encoded. */
export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64url(bytes);
}

/** Hex SHA-256 of the token; this is the session id stored in D1. */
export async function hashSessionToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function newSessionExpiry(now: number): Date {
  return new Date(now + SESSION_TTL_MS);
}

export type SessionCheck =
  | { status: "expired" }
  | { status: "valid" }
  /** Still valid, but should be extended to `expiresAt`. */
  | { status: "refresh"; expiresAt: Date };

export function checkSession(expiresAt: Date, now: number): SessionCheck {
  const left = expiresAt.getTime() - now;
  if (left <= 0) return { status: "expired" };
  if (left < SESSION_REFRESH_BELOW_MS) return { status: "refresh", expiresAt: newSessionExpiry(now) };
  return { status: "valid" };
}

/**
 * True when the request arrived over https. Cookies are only marked `Secure` then:
 * Safari drops `Secure` cookies on plain http://localhost, which breaks local sign-in.
 * Deployed traffic on workers.dev is always https, so production cookies stay `Secure`.
 */
export function isHttps(url: string): boolean {
  return new URL(url).protocol === "https:";
}

/** Flags for the session cookie and the short-lived OAuth cookies. */
export function cookieOptions(expires: Date, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    expires,
  } as const;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
