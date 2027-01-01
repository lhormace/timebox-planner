import { describe, expect, it } from "vitest";
import { getPhase, readCode } from "@/lib/session";

describe("sign-in steps", () => {
  it("SES-01 asks for each step in turn", () => {
    expect(getPhase({ signedIn: false })).toBe("signedOut");
    expect(getPhase({ signedIn: true, level: "aal1", nextLevel: "aal1" })).toBe("needsEnroll");
    expect(getPhase({ signedIn: true, level: "aal1", nextLevel: "aal2" })).toBe("needsTotp");
    expect(getPhase({ signedIn: true, level: "aal2" })).toBe("needsProfile");
    expect(getPhase({ signedIn: true, level: "aal2", hasProfile: true, accountCount: 0 })).toBe("needsAccount");
    expect(getPhase({ signedIn: true, level: "aal2", hasProfile: true, accountCount: 1 })).toBe("ready");
  });
  it("SES-02 reads a six digit code however it was typed", () => {
    expect(readCode("１２３ ４５６")).toBe("123456");
    expect(readCode("12345")).toBeUndefined();
    expect(readCode("12345a")).toBeUndefined();
  });
});
