// The parts of Supabase that the migration relies on, on an in-process Postgres.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const STUBS = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema extensions;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select (auth.jwt() ->> 'sub')::uuid $$;
create schema vault;
create table vault.secrets (name text primary key, secret text);
create view vault.decrypted_secrets as select name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text) returns void language sql as
  $$ insert into vault.secrets values (n, s) $$;
create schema realtime;
create table realtime.messages (topic text, event text, payload jsonb);
alter table realtime.messages enable row level security;
create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
  language sql security definer as $$ insert into realtime.messages values (topic, event, payload) $$;
create function realtime.topic() returns text language sql stable as
  $$ select current_setting('realtime.topic', true) $$;
grant usage on schema public, auth, extensions, realtime to anon, authenticated, service_role;
grant select on realtime.messages to authenticated;
-- Supabase lets everyone run new public functions; the migration must undo that.
alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

export type Who = { id: string; email: string; aal?: "aal1" | "aal2" } | null;

export async function createDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(STUBS);
  for (const file of ["0001_init.sql", "0002_baselines.sql", "0003_import.sql", "0004_invite.sql", "0005_order_and_replace.sql"]) {
    await db.exec(readFileSync(`${process.cwd()}/supabase/migrations/${file}`, "utf8"));
  }

  // One connection is shared, so queries for different people take turns.
  let turn: Promise<unknown> = Promise.resolve();
  function as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []) {
    const result = turn.then(() => run<T>(who, sql, params));
    turn = result.catch(() => {});
    return result;
  }

  // Runs a query the way the API would for that person.
  async function run<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []) {
    const claims = who ? JSON.stringify({ sub: who.id, email: who.email, aal: who.aal ?? "aal2" }) : "";
    await db.query("select set_config('request.jwt.claims', $1, false)", [claims]);
    await db.exec(`set role ${who ? "authenticated" : "anon"}`);
    try {
      return await db.query<T>(sql, params);
    } finally {
      await db.exec("reset role");
    }
  }
  return { db, as };
}
