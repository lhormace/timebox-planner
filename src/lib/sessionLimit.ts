// How long a sign-in lasts in this browser. The app enforces this itself; the
// server-side limits need Supabase's paid plan.
export const IDLE_LIMIT_MS = 60 * 60 * 1000; // without any operation
export const MAX_AGE_MS = 12 * 60 * 60 * 1000; // from the sign-in, however busy

export function isExpired(now: number, signedInAt: number, lastActiveAt = 0): boolean {
  return now - signedInAt >= MAX_AGE_MS || now - Math.max(signedInAt, lastActiveAt) >= IDLE_LIMIT_MS;
}

// When this session proved who it was. Refreshing the token doesn't change it.
export function signedInAt(accessToken: string): number | undefined {
  try {
    const claims = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const times = (claims.amr as { timestamp: number }[]).map((a) => a.timestamp);
    return times.length ? Math.min(...times) * 1000 : undefined;
  } catch {
    return undefined;
  }
}
