// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { chooseAccount, rememberAccount } from "./accountChoice";

const accounts = [{ id: "a" }, { id: "b" }];

describe("which account is shown", () => {
  it("SES-06 is the remembered one, or the first if that is gone", () => {
    expect(chooseAccount(accounts).id).toBe("a");
    rememberAccount("b");
    expect(chooseAccount(accounts).id).toBe("b");
    rememberAccount("left");
    expect(chooseAccount(accounts).id).toBe("a");
  });
});
