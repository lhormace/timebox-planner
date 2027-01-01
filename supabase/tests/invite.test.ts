// @vitest-environment node
// The invite function against the real SQL, with the mail and auth APIs faked.
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { handle } from "../functions/invite/index";
import { createDatabase } from "./setup";

type Database = Awaited<ReturnType<typeof createDatabase>>;

const owner = { id: uuid(), email: "owner@example.test" };
const editor = { id: uuid(), email: "editor@example.test" };
const account = uuid();
const APP = "https://app.example.test";
const ENV: Record<string, string> = {
  APP_URL: `${APP}/`, SUPABASE_URL: "https://db.example.test", RESEND_API_KEY: "test-mail-key",
  SUPABASE_PUBLISHABLE_KEYS: '{"default":"test-public"}', SUPABASE_SECRET_KEYS: '{"default":"test-secret"}',
};

let t: Database;
let mails: { to: string[]; subject: string; html: string }[] = [];
let mailStatus = 200;

const token = (aal: string) => `x.${Buffer.from(JSON.stringify({ aal })).toString("base64url")}.x`;

function server(who: typeof owner): typeof fetch {
  return (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const body = init.body ? JSON.parse(init.body as string) : undefined;
    if (url.pathname === "/auth/v1/user") return Response.json({ id: who.id });
    if (url.pathname === "/auth/v1/admin/users") return Response.json({}, { status: body.email === owner.email ? 422 : 200 });
    if (url.pathname === "/rest/v1/account_users") {
      const r = await t.as(who, "select role from account_users where account_id = $1 and user_id = $2 and role = 'owner'",
        [url.searchParams.get("account_id")!.slice(3), who.id]);
      return Response.json(r.rows);
    }
    if (url.pathname === "/rest/v1/rpc/create_invitation") {
      await t.db.exec("set role service_role");
      try {
        const r = await t.db.query<{ n: string }>("select create_invitation($1, $2, $3, $4, $5) as n",
          [body.p_account, body.p_inviter, body.p_email, body.p_role, body.p_can_view_cost]);
        return Response.json(r.rows[0].n);
      } catch (error) {
        return new Response((error as Error).message, { status: 400 });
      } finally {
        await t.db.exec("reset role");
      }
    }
    mails.push(body);
    return new Response("{}", { status: mailStatus });
  }) as typeof fetch;
}

const invite = (body: object, options: { who?: typeof owner; aal?: string; origin?: string; method?: string } = {}) =>
  handle(
    new Request("https://db.example.test/functions/v1/invite", {
      method: options.method ?? "POST",
      headers: { origin: options.origin ?? APP, authorization: `Bearer ${token(options.aal ?? "aal2")}` },
      ...(options.method !== "OPTIONS" && { body: JSON.stringify(body) }),
    }),
    (name) => ENV[name],
    server(options.who ?? owner)
  );
const request = { accountId: account, email: "New.Person@example.test", role: "editor", canViewCost: false };
const pending = async () =>
  (await t.db.query<{ email: string; role: string }>("select email, role from invitations where accepted_at is null")).rows;

beforeAll(async () => {
  t = await createDatabase();
  for (const p of [owner, editor]) await t.db.query("insert into auth.users values ($1, $2)", [p.id, p.email]);
  await t.as(owner, "select create_account($1, $2)", [account, "<b>本社</b>"]);
  await t.db.query("insert into account_users values ($1, $2, 'editor', true)", [account, editor.id]);
}, 60_000);

describe("invite function", () => {
  it("INV-01 records the invitation and mails a link, with the name escaped", async () => {
    expect((await invite(request)).status).toBe(200);
    expect(await pending()).toEqual([{ email: "new.person@example.test", role: "editor" }]);
    expect(mails[0].to).toEqual(["new.person@example.test"]);
    expect(mails[0].html).toContain(`${APP}/login`);
    expect(mails[0].html).toContain("&lt;b&gt;本社");
    expect(mails[0].html).not.toContain("<b>本社");
  });
  it("INV-02 replaces the earlier invitation to the same address", async () => {
    await invite({ ...request, role: "viewer" });
    expect(await pending()).toEqual([{ email: "new.person@example.test", role: "viewer" }]);
  });
  it("INV-03 answers the same for an address that already has a user", async () => {
    const res = await invite({ ...request, email: owner.email });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
  });
  it("INV-04 refuses others, a missing code, other origins and bad input", async () => {
    mails = [];
    expect((await invite(request, { who: editor })).status).toBe(403);
    expect((await invite(request, { aal: "aal1" })).status).toBe(403);
    expect((await invite(request, { origin: "https://evil.example.test" })).status).toBe(403);
    for (const bad of [{ role: "owner" }, { email: "a@b" }, { email: "a@example.test\r\nBcc: x" }, { accountId: "1 or 1" }]) {
      expect((await invite({ ...request, ...bad })).status).toBe(400);
    }
    expect(mails).toEqual([]);
    const options = await invite({}, { method: "OPTIONS" });
    expect([options.status, options.headers.get("access-control-allow-origin")]).toEqual([204, APP]);
  });
  it("INV-05 the function's database call is closed to signed-in people", async () => {
    await expect(t.as(owner, "select create_invitation($1, $2, 'a@example.test', 'editor', false)", [account, owner.id]))
      .rejects.toThrow("permission denied");
  });
  it("INV-06 says when the mail could not be sent", async () => {
    mailStatus = 500;
    const res = await invite({ ...request, email: "c@example.test" });
    expect([res.status, await res.json()]).toEqual([502, { error: "mail_failed" }]);
    mailStatus = 200;
  });
  it("INV-07 stops at 20 a day, counting repeats", async () => {
    let status = 200;
    let sent = 0;
    while (status === 200 && sent < 30) {
      status = (await invite(request)).status;
      sent++;
    }
    expect(status).toBe(429);
    // Four were recorded above.
    expect(sent).toBe(17);
  });
});
