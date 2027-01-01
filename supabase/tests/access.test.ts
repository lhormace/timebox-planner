// @vitest-environment node
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createDatabase, Who } from "./setup";

type Database = Awaited<ReturnType<typeof createDatabase>>;
const person = (name: string): NonNullable<Who> => ({ id: uuid(), email: `${name}@example.test` });

const owner = person("owner");
const editor = person("editor"); // not allowed to see money
const viewer = person("viewer");
const other = person("other"); // owner of another account
const account = uuid();
const otherAccount = uuid();
const project = uuid();
const member = uuid();
const task = uuid();
const partner = uuid();
const order = uuid();
const partnerTask = uuid();
const deliverable = uuid();
let t: Database;

const rows = async (who: Who, sql: string, params: unknown[] = []) => (await t.as(who, sql, params)).rows;

beforeAll(async () => {
  t = await createDatabase();
  for (const p of [owner, editor, viewer, other]) {
    await t.db.query("insert into auth.users values ($1, $2)", [p.id, p.email]);
  }
  await t.as(owner, "select create_account($1, '本社')", [account]);
  await t.as(other, "select create_account($1, '他社')", [otherAccount]);
  await t.db.query("insert into account_users values ($1,$2,'editor',false), ($1,$3,'viewer',false)", [account, editor.id, viewer.id]);
  await t.as(owner, "insert into projects (id, account_id, name, color) values ($1,$2,'P','#000')", [project, account]);
  await t.as(owner, "insert into members (id, account_id, last_name, first_name, color) values ($1,$2,'架空','一郎','#000')", [member, account]);
  await t.as(editor, "insert into tasks (id, account_id, project_id, title, estimated_hours, deadline) values ($1,$2,$3,'T',8,'2027-03-31')", [task, account, project]);
  await t.as(editor, "insert into placements (account_id, task_id, member_id, date, hours) values ($1,$2,$3,'2027-03-01',8)", [account, task, member]);
  await t.as(owner, "select set_member_rate($1, 50000, null)", [member]);
  await t.as(owner, "insert into partners (id, account_id, name) values ($1,$2,'協力会社')", [partner, account]);
  await t.as(owner, "insert into purchase_orders (id, account_id, project_id, partner_id, title, kind, status, start_date, due_date) values ($1,$2,$3,$4,'発注','fixed','draft','2027-03-01','2027-03-20')", [order, account, project, partner]);
  await t.as(owner, "insert into tasks (id, account_id, project_id, kind, title, estimated_hours, start_date, deadline) values ($1,$2,$3,'partner','成果物',0,'2027-03-01','2027-03-20')", [partnerTask, account, project]);
  await t.as(owner, "insert into deliverables (id, account_id, purchase_order_id, task_id) values ($1,$2,$3,$4)", [deliverable, account, order, partnerTask]);
}, 60_000);

const READABLE = ["accounts", "projects", "members", "tasks", "placements", "task_history", "purchase_orders"];

describe("database access control", () => {
  it("DB-01 gives nothing to someone who isn't signed in", async () => {
    for (const table of READABLE) {
      await expect(t.as(null, `select * from ${table}`)).rejects.toThrow(/permission denied/);
    }
    await expect(t.as(null, "select get_costs($1)", [account])).rejects.toThrow(/permission denied/);
  });
  it("DB-02 gives nothing before the authenticator app, even to the owner", async () => {
    const half = { ...owner, aal: "aal1" as const };
    for (const table of READABLE) expect(await rows(half, `select * from ${table}`)).toEqual([]);
    await expect(t.as(half, "select create_account($1, 'x')", [uuid()])).rejects.toThrow(/forbidden/);
    expect(await rows(half, "select * from get_costs($1)", [account])).toEqual([]);
  });
  it("DB-03 hides another account and refuses writes into it", async () => {
    for (const table of READABLE.slice(1)) expect(await rows(other, `select * from ${table}`)).toEqual([]);
    await expect(t.as(other, "insert into projects (id, account_id, name, color) values ($1,$2,'x','#000')", [uuid(), account])).rejects.toThrow(/row-level security/);
    expect((await t.as(other, "delete from tasks")).affectedRows).toBe(0);
    // Its own account id with another account's project must not work either.
    await expect(t.as(other, "insert into tasks (id, account_id, project_id, title, estimated_hours, deadline) values ($1,$2,$3,'x',1,'2027-01-01')", [uuid(), otherAccount, project])).rejects.toThrow(/foreign key/);
  });
  it("DB-04 lets a viewer read but not write", async () => {
    expect(await rows(viewer, "select * from tasks")).toHaveLength(2);
    await expect(t.as(viewer, "insert into teams (id, account_id, name, color) values ($1,$2,'x','#000')", [uuid(), account])).rejects.toThrow(/row-level security/);
    expect((await t.as(viewer, "update tasks set title = 'x'")).affectedRows).toBe(0);
  });
  it("DB-05 shows money only to those allowed, and stores it encrypted", async () => {
    expect(await rows(owner, "select value from get_costs($1)", [account])).toEqual([{ value: 50000 }]);
    expect(await rows(editor, "select * from get_costs($1)", [account])).toEqual([]);
    await expect(t.as(editor, "select set_member_rate($1, 1, 1)", [member])).rejects.toThrow(/forbidden/);
    await expect(t.as(owner, "select * from member_rates")).rejects.toThrow(/permission denied/);
    await expect(t.as(owner, "select private.cost_key()")).rejects.toThrow(/permission denied/);
    const stored = await t.db.query<{ v: string }>("select encode(rate_enc, 'escape') as v from member_rates");
    expect(stored.rows[0].v).not.toContain("50000");
  });
  it("DB-06 notices an encrypted value moved to another row", async () => {
    const second = uuid();
    await t.as(owner, "insert into members (id, account_id, last_name, first_name, color) values ($1,$2,'仮名','二郎','#000')", [second, account]);
    await t.db.query("insert into member_rates (member_id, account_id, rate_enc) select $1, account_id, rate_enc from member_rates where member_id = $2", [second, member]);
    await expect(t.as(owner, "select * from get_costs($1)", [account])).rejects.toThrow(/amount_moved/);
    await t.db.query("delete from member_rates where member_id = $1", [second]);
  });
  it("DB-07 counts versions, reports conflicts and records history", async () => {
    await t.as(editor, "update tasks set progress_pct = 40 where id = $1", [task]);
    expect(await rows(owner, "select version from tasks where id = $1", [task])).toEqual([{ version: 2 }]);
    expect((await t.as(owner, "update tasks set title = 'y' where id = $1 and version = 1", [task])).affectedRows).toBe(0);
    await expect(t.as(owner, "select set_member_rate($1, 60000, null)", [member])).rejects.toThrow(/conflict/);
    expect(await rows(viewer, "select progress_pct, done from task_history where task_id = $1", [task])).toEqual([{ progress_pct: 40, done: false }]);
    await expect(t.as(owner, "delete from task_history")).rejects.toThrow(/permission denied/);
  });
  it("DB-08 refuses loops, partner assignments and removing the last owner", async () => {
    const second = uuid();
    await t.as(owner, "insert into tasks (id, account_id, project_id, title, estimated_hours, deadline) values ($1,$2,$3,'U',1,'2027-03-31')", [second, account, project]);
    await t.as(owner, "insert into task_dependencies values ($1,$2,$3)", [account, task, second]);
    await expect(t.as(owner, "insert into task_dependencies values ($1,$2,$3)", [account, second, task])).rejects.toThrow(/dependency_cycle/);
    await expect(t.as(owner, "insert into task_assignees values ($1,$2,$3)", [account, partnerTask, member])).rejects.toThrow(/partner_task/);
    await expect(t.as(owner, "delete from account_users where user_id = $1", [owner.id])).rejects.toThrow(/last_owner/);
    await expect(t.as(editor, "update account_users set role = 'owner' where user_id = $1", [editor.id])).resolves.toMatchObject({ affectedRows: 0 });
  });
  it("DB-09 protects an order once placed, and the pass and acceptance rules", async () => {
    const place = "update purchase_orders set status = 'ordered', ordered_on = '2027-03-01' where id = $1";
    await expect(t.as(owner, place, [order])).rejects.toThrow(/amount_missing/);
    await t.as(owner, "select set_amount('purchase', $1, 300000, null)", [order]);
    await t.as(owner, place, [order]);
    await expect(t.as(owner, "select set_amount('purchase', $1, 1, 1)", [order])).rejects.toThrow(/ordered/);
    await expect(t.as(owner, "delete from purchase_orders where id = $1", [order])).rejects.toThrow(/ordered/);
    await expect(t.as(owner, "delete from deliverables where id = $1", [deliverable])).rejects.toThrow(/ordered/);
    await expect(t.as(owner, "update deliverables set accepted_on = '2027-03-10' where id = $1", [deliverable])).rejects.toThrow(/not_passed/);
    const submission = uuid();
    await t.as(owner, "insert into submissions (id, account_id, deliverable_id, round, received_on) values ($1,$2,$3,1,'2027-03-05')", [submission, account, deliverable]);
    await t.as(owner, "insert into test_cases (id, account_id, deliverable_id, title) values ($1,$2,$3,'項目')", [uuid(), account, deliverable]);
    await expect(t.as(owner, "update submissions set test_started_on='2027-03-06', judged_on='2027-03-08', result='passed' where id = $1", [submission])).rejects.toThrow(/cannot_pass/);
  });
  it("DB-10 accepts an invitation only for its address and in time", async () => {
    const guest = person("guest");
    await t.db.query("insert into auth.users values ($1, $2)", [guest.id, guest.email]);
    const invite = async (expires: string) =>
      (await t.db.query<{ id: string }>(`insert into invitations (account_id, email, role, expires_at) values ($1,$2,'viewer', now() + interval '${expires}') returning id`, [account, guest.email])).rows[0].id;
    const old = await invite("-1 day");
    await expect(t.as(guest, "select accept_invitation($1)", [old])).rejects.toThrow(/invitation_invalid/);
    await t.db.query("delete from invitations");
    const id = await invite("7 days");
    await expect(t.as(other, "select accept_invitation($1)", [id])).rejects.toThrow(/invitation_invalid/);
    expect(await rows(guest, "select account_name from my_invitations()")).toEqual([{ account_name: "本社" }]);
    await t.as(guest, "select accept_invitation($1)", [id]);
    expect(await rows(guest, "select * from projects")).toHaveLength(1);
    await t.as(owner, "delete from account_users where user_id = $1", [guest.id]);
    expect(await rows(guest, "select * from projects")).toEqual([]);
  });
  it("DB-11 sends change notices only to members", async () => {
    const seen = async (who: Who) => {
      await t.db.query("select set_config('realtime.topic', $1, false)", [`account:${account}`]);
      return (await rows(who, "select payload from realtime.messages where topic = $1", [`account:${account}`])).length;
    };
    expect(await seen(viewer)).toBeGreaterThan(0);
    expect(await seen(other)).toBe(0);
  });
  it("DB-12 keeps a member with recorded work", async () => {
    await expect(t.as(owner, "delete from members where id = $1", [member])).rejects.toThrow(/foreign key/);
    await expect(t.as(owner, "delete from partners where id = $1", [partner])).rejects.toThrow(/foreign key/);
  });
  it("DB-13 deletes a whole account, ordered records included", async () => {
    await t.as(owner, "delete from accounts where id = $1", [account]);
    for (const table of ["tasks", "purchase_orders", "secure_amounts", "account_users"]) {
      const left = await t.db.query<{ n: number }>(`select count(*)::int as n from ${table} where account_id = $1`, [account]);
      expect(left.rows[0].n).toBe(0);
    }
  });
});
