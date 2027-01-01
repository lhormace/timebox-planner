// Signs this browser out when the sign-in has lasted too long.
import { isExpired, signedInAt } from "@/lib/sessionLimit";
import { getSupabase } from "@/lib/supabase";

const ACTIVE_KEY = "timebox-planner-last-active"; // shared by all tabs
export const EXPIRED_KEY = "timebox-planner-expired";

const lastActive = () => Number(localStorage.getItem(ACTIVE_KEY)) || 0;

// True if it was too old and has been signed out.
export async function signOutIfExpired(): Promise<boolean> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  if (!data.session) return false;
  const since = signedInAt(data.session.access_token);
  if (since === undefined || !isExpired(Date.now(), since, lastActive())) return false;
  sessionStorage.setItem(EXPIRED_KEY, "1");
  // Other devices stay signed in.
  await supabase.auth.signOut({ scope: "local" });
  return true;
}

export function watchSession(): () => void {
  let noted = 0;
  const active = () => {
    if (Date.now() - noted < 30_000) return;
    noted = Date.now();
    // Check first, so that coming back doesn't revive an expired sign-in.
    void signOutIfExpired().then((expired) => {
      if (!expired) localStorage.setItem(ACTIVE_KEY, String(Date.now()));
    });
  };
  const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  events.forEach((e) => window.addEventListener(e, active, { passive: true }));
  const timer = setInterval(() => void signOutIfExpired(), 30_000);
  return () => {
    events.forEach((e) => window.removeEventListener(e, active));
    clearInterval(timer);
  };
}
