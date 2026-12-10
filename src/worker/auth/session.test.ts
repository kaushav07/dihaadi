import { describe, expect, it } from "vitest";
import {
  checkSession,
  cookieOptions,
  generateSessionToken,
  hashSessionToken,
  isHttps,
  newSessionExpiry,
  SESSION_REFRESH_BELOW_MS,
  SESSION_TTL_MS,
} from "./session";

const DAY = 24 * 60 * 60 * 1000;

describe("session tokens", () => {
  it("are random, url-safe and 256 bits long", () => {
    const a = generateSessionToken();
    const b = generateSessionToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("hash to a stable hex SHA-256 that differs from the token", async () => {
    // SHA-256("abc") from FIPS 180-2.
    expect(await hashSessionToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    const token = generateSessionToken();
    expect(await hashSessionToken(token)).not.toContain(token);
  });
});

describe("session expiry", () => {
  const now = Date.UTC(2026, 0, 1);

  it("lasts 30 days", () => {
    expect(SESSION_TTL_MS).toBe(30 * DAY);
    expect(newSessionExpiry(now).getTime()).toBe(now + 30 * DAY);
  });

  it("is valid without a write for the first half of its life", () => {
    expect(checkSession(new Date(now + 30 * DAY), now)).toEqual({ status: "valid" });
    expect(checkSession(new Date(now + SESSION_REFRESH_BELOW_MS + 1), now)).toEqual({ status: "valid" });
  });

  it("slides forward another 30 days once less than half is left", () => {
    expect(checkSession(new Date(now + 2 * DAY), now)).toEqual({
      status: "refresh",
      expiresAt: new Date(now + 30 * DAY),
    });
  });

  it("is expired at or after its expiry", () => {
    expect(checkSession(new Date(now), now)).toEqual({ status: "expired" });
    expect(checkSession(new Date(now - 1), now)).toEqual({ status: "expired" });
  });
});

describe("cookie flags", () => {
  it("are HttpOnly, Secure, SameSite=Lax for the whole site", () => {
    const expires = new Date(0);
    expect(cookieOptions(expires, true)).toEqual({ httpOnly: true, secure: true, sameSite: "Lax", path: "/", expires });
    expect(cookieOptions(expires, false).secure).toBe(false);
  });
});

describe("isHttps", () => {
  it("is true only for https URLs", () => {
    expect(isHttps("https://dihaadi.example.workers.dev/api/auth/me")).toBe(true);
    expect(isHttps("http://localhost:5173/api/auth/me")).toBe(false);
  });
});
