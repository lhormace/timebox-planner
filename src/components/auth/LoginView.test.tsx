// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginView } from "@/components/auth/LoginView";

// Marks the links that stay inside the app without loading the page again.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href} data-in-app="">{children}</a>,
}));
vi.mock("@/lib/supabase", () => ({ isServerConfigured: true, getSupabase: () => ({}) }));
vi.mock("@/lib/readSession", () => ({
  readSession: async () => ({ phase: "ready", userId: "u", email: "a@example.test", accounts: [{ id: "a", name: "A" }] }),
}));
vi.mock("@/components/auth/AuthSteps", () => ({
  AccountStep: () => null, EnrollStep: () => null, Invitations: () => null,
  PasswordStep: () => null, ProfileStep: () => null, TotpStep: () => null,
}));

afterEach(cleanup);

describe("ログインした後の画面", () => {
  it("LGN-01 タイムラインに戻るときは、ページを読み直す", async () => {
    render(<LoginView />);
    const back = await screen.findByText("← タイムラインに戻る");
    expect(back.getAttribute("href")).toBe("/");
    expect(back.hasAttribute("data-in-app")).toBe(false);
  });
});
