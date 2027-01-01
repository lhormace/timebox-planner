import { describe, expect, it } from "vitest";
import { decryptFile, encryptFile, isEncrypted } from "./fileCrypto";

const plain = JSON.stringify({ name: "架空の顧客", amount: 1234567, long: "あ".repeat(100_000) });

describe("encrypted files", () => {
  it("ENC-01 hides the content and opens with the same password", async () => {
    const saved = await encryptFile(plain, "test-pass-1");
    expect(isEncrypted(saved)).toBe(true);
    expect(saved).not.toContain("架空の顧客");
    expect(saved).not.toContain("1234567,");
    expect(await decryptFile(saved, "test-pass-1")).toBe(plain);
  });
  it("ENC-02 refuses a wrong password and an altered file", async () => {
    const saved = await encryptFile("{}", "test-pass-1");
    await expect(decryptFile(saved, "test-pass-2")).rejects.toThrow("パスワード");
    const e = JSON.parse(saved);
    const altered = JSON.stringify({ ...e, data: (e.data[0] === "A" ? "B" : "A") + e.data.slice(1) });
    await expect(decryptFile(altered, "test-pass-1")).rejects.toThrow("パスワード");
    await expect(decryptFile(JSON.stringify({ ...e, iterations: 1e12 }), "test-pass-1")).rejects.toThrow("不正");
  });
  it("ENC-03 differs every time and still reads plain files", async () => {
    expect(await encryptFile("{}", "test-pass-1")).not.toBe(await encryptFile("{}", "test-pass-1"));
    expect(isEncrypted("{}")).toBe(false);
    expect(await decryptFile('{"a":1}', "")).toBe('{"a":1}');
  });
});
