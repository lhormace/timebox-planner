// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { endTrial, isTrial, startTrial } from "./trial";

describe("using it without signing in", () => {
  it("SES-07 is on only after it was chosen, and ending it keeps the data", () => {
    localStorage.setItem("timebox-planner", "data");
    expect(isTrial()).toBe(false);
    startTrial();
    expect(isTrial()).toBe(true);
    endTrial();
    expect(isTrial()).toBe(false);
    expect(localStorage.getItem("timebox-planner")).toBe("data");
  });
});
