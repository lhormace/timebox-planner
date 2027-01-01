import { describe, expect, it } from "vitest";
import { IDLE_LIMIT_MS, isExpired, MAX_AGE_MS, signedInAt } from "./sessionLimit";

const token = (claims: object) => `x.${btoa(JSON.stringify(claims))}.x`;
const start = 1_000_000_000;

describe("how long a sign-in lasts", () => {
  it("SES-03 ends after an hour without any operation", () => {
    expect(isExpired(start + IDLE_LIMIT_MS - 1, start)).toBe(false);
    expect(isExpired(start + IDLE_LIMIT_MS, start)).toBe(true);
    expect(isExpired(start + IDLE_LIMIT_MS, start, start + 10)).toBe(false);
    // Activity from before this sign-in doesn't count against it.
    expect(isExpired(start + 1, start, start - IDLE_LIMIT_MS * 5)).toBe(false);
  });
  it("SES-04 ends 12 hours after the sign-in even while in use", () => {
    expect(isExpired(start + MAX_AGE_MS, start, start + MAX_AGE_MS - 1)).toBe(true);
  });
  it("SES-05 reads the sign-in time from the token", () => {
    expect(signedInAt(token({ amr: [{ method: "totp", timestamp: 200 }, { method: "password", timestamp: 100 }] }))).toBe(100_000);
    expect(signedInAt(token({}))).toBeUndefined();
    expect(signedInAt("broken")).toBeUndefined();
  });
});
