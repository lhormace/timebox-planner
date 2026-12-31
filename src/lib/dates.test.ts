import { describe, expect, it } from "vitest";
import { isIsoDate, roundHours, toIsoDate } from "@/lib/dates";

describe("dates", () => {
  it("DAT-01 uses the local date, not UTC", () => {
    expect(toIsoDate(new Date(2026, 0, 1, 0, 30))).toBe("2026-01-01");
  });
  it.each(["2026-03-02", "2028-02-29"])("DAT-02 accepts the real date %s", (value) => {
    expect(isIsoDate(value)).toBe(true);
  });
  it.each(["2026-02-29", "2026-13-01", "2026-3-2", "", null, 20260302])(
    "DAT-03 rejects %s",
    (value) => {
      expect(isIsoDate(value)).toBe(false);
    }
  );
  it("DAT-04 removes floating point noise from hours", () => {
    expect(roundHours(0.1 + 0.2)).toBe(0.3);
  });
});
