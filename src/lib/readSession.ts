import { getPhase, Phase } from "@/lib/session";
import { getSupabase } from "@/lib/supabase";

export type Session = {
  phase: Phase;
  userId?: string;
  email?: string;
  accounts: { id: string; name: string; role?: string }[];
  failed?: boolean;
};

// Reads where this browser's sign-in stands.
export async function readSession(): Promise<Session> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) return { phase: "signedOut", accounts: [] };
  const base = { userId: user.id, email: user.email, accounts: [] as Session["accounts"] };
  const { data: level, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (level.currentLevel !== "aal2") {
    return { ...base, phase: getPhase({ signedIn: true, level: level.currentLevel, nextLevel: level.nextLevel }) };
  }
  const profile = await supabase.from("profiles").select("user_id").eq("user_id", user.id).maybeSingle();
  const joined = await supabase.from("account_users").select("role, accounts(id, name)").eq("user_id", user.id);
  if (profile.error || joined.error) throw profile.error ?? joined.error;
  const accounts = (joined.data as unknown as { role: string; accounts: { id: string; name: string } }[]).map((r) => ({
    ...r.accounts,
    role: r.role,
  }));
  return {
    ...base,
    accounts,
    phase: getPhase({ signedIn: true, level: "aal2", hasProfile: Boolean(profile.data), accountCount: accounts.length }),
  };
}
