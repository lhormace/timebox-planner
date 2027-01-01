// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AuthenticatorSection } from "./AuthenticatorSection";

let factors: { id: string; friendly_name: string; created_at: string; status: string }[];
const factor = (id: string, name: string) => ({ id, friendly_name: name, created_at: "2027-01-01T00:00:00Z", status: "verified" });
const mfa = {
  listFactors: vi.fn(async () => ({ data: { totp: factors, all: factors }, error: null })),
  enroll: vi.fn(async (o: { friendlyName: string }) => ({ data: { id: "new", totp: { qr_code: "data:,", secret: "S" } }, error: null, o })),
  challengeAndVerify: vi.fn(async () => {
    factors = [...factors, factor("new", "予備")];
    return { error: null };
  }),
  unenroll: vi.fn(async ({ factorId }: { factorId: string }) => {
    factors = factors.filter((f) => f.id !== factorId);
    return { error: null };
  }),
};
vi.mock("@/lib/supabase", () => ({ getSupabase: () => ({ auth: { mfa } }) }));

beforeEach(() => {
  factors = [factor("a", "totp-1")];
  vi.clearAllMocks();
});

describe("the authenticator apps of a person", () => {
  it("MFA-01 warns about a single app and doesn't offer to remove it", async () => {
    render(<AuthenticatorSection />);
    expect(await screen.findByText("最初に登録したアプリ")).toBeInTheDocument();
    expect(screen.getByText(/登録が1つだけです/)).toBeInTheDocument();
    expect(screen.queryByText("解除")).toBeNull();
  });
  it("MFA-02 registers a spare under its name without touching the first", async () => {
    render(<AuthenticatorSection />);
    await screen.findByText("最初に登録したアプリ");
    fireEvent.change(screen.getByLabelText("予備の認証アプリの名前"), { target: { value: "予備" } });
    fireEvent.click(screen.getByText("予備を追加"));
    await screen.findByAltText("認証アプリに登録する QR コード");
    fireEvent.change(screen.getByLabelText("コード"), { target: { value: "123456" } });
    fireEvent.click(screen.getByText("登録する"));
    expect(await screen.findByText("予備")).toBeInTheDocument();
    expect(mfa.enroll).toHaveBeenCalledWith({ factorType: "totp", issuer: "Timebox Planner", friendlyName: "予備" });
    expect(mfa.unenroll).not.toHaveBeenCalled();
  });
  it("MFA-03 removes one of two, but never the last", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    factors = [factor("a", "totp-1"), factor("b", "予備")];
    render(<AuthenticatorSection />);
    const buttons = await screen.findAllByText("解除");
    factors = [factors[0]]; // removed on another screen
    fireEvent.click(buttons[0]);
    expect(await screen.findByText("最後の1つは解除できません")).toBeInTheDocument();
    expect(mfa.unenroll).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("解除")).toBeNull());
  });
});
