import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Both values are public. Without them the app only has the local trial mode.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

let client: SupabaseClient | undefined;

export const isServerConfigured = Boolean(url && key);

export function getSupabase(): SupabaseClient {
  if (!url || !key) throw new Error("Supabase is not configured");
  return (client ??= createClient(url, key));
}
