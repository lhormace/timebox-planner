// @vitest-environment happy-dom
// A saved file → an account → a saved file must keep every value.
import { randomUUID as uuid } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import v1 from "@/lib/fixtures/schema-v1.json";
import v2 from "@/lib/fixtures/schema-v2.json";
import v3 from "@/lib/fixtures/schema-v3.json";
import v4 from "@/lib/fixtures/schema-v4.json";
import v5 from "@/lib/fixtures/schema-v5.json";
import { buildExport, omitsAmounts, parseImport, PlannerData } from "@/lib/dataPortability";
import { buildImport, importProblems } from "@/lib/repository/importData";
import { loadAccount, saveChanges } from "@/lib/repository/sync";
import { backendFor, Database } from "./backend";
import { createDatabase } from "./setup";

const owner = { id: uuid(), email: "owner@example.test" };
const editor = { id: uuid(), email: "editor@example.test" };
let t: Database;

async function throughServer(file: string, account: string = uuid()) {
  await t.as(owner, "select create_account($1, 'A')", [account]);
  const { data, payload } = buildImport(parseImport(file));
  await backendFor(t, owner).rpc("import_account_data", { p_account: account, p_data: payload });
  const loaded: PlannerData = (await loadAccount(backendFor(t, owner), account, owner.id)).data;
  return { sent: data, back: parseImport(JSON.stringify(buildExport(loaded))) };
}

beforeAll(async () => {
  t = await createDatabase();
  for (const p of [owner, editor]) await t.db.query("insert into auth.users values ($1, $2)", [p.id, p.email]);
}, 60_000);

describe("between a saved file and an account", () => {
  it.each([v1, v2, v3, v4, v5])("RTP-01 keeps every value of a version $schemaVersion file", async (fixture) => {
    const { sent, back } = await throughServer(JSON.stringify(fixture));
    // The order of every list included.
    expect(back).toEqual(sent);
  });
  it("RTP-02 names what an account can't hold before sending it", () => {
    const data = parseImport(JSON.stringify(v1));
    expect(importProblems(data)).toEqual([]);
    data.projects[0].endDate = "2026-02-01";
    expect(importProblems(data)).toHaveLength(1);
  });
  it("RTP-03 keeps the order, and puts later additions last", async () => {
    const data = parseImport(JSON.stringify(v5));
    const [task] = data.tasks;
    for (let i = 0; i < 40; i++) data.tasks.push({ ...task, id: `n${i}`, title: `作業${i}`, phaseId: undefined });
    data.changeOrders.reverse(); // the partner's change before the client's it refers to
    const account = uuid();
    const { sent, back } = await throughServer(JSON.stringify(buildExport(data)), account);
    expect(back.tasks.map((x) => x.title)).toEqual(data.tasks.map((x) => x.title));
    expect(back.changeOrders).toEqual(sent.changeOrders);

    const loaded = await loadAccount(backendFor(t, owner), account, owner.id);
    const added = { ...loaded.data.tasks[0], id: uuid(), title: "あとから", phaseId: undefined, memberIds: [], placements: [] };
    const after = { ...loaded.data, tasks: [...loaded.data.tasks, added] };
    await saveChanges({ backend: backendFor(t, owner), accountId: account, before: loaded.data, after, versions: loaded.versions, canViewCost: true });
    const again = (await loadAccount(backendFor(t, owner), account, owner.id)).data;
    expect(again.tasks.map((x) => x.title)).toEqual(after.tasks.map((x) => x.title));
  });
  it("RTP-04 replaces everything at once, or changes nothing", async () => {
    const account = uuid();
    await throughServer(JSON.stringify(v5), account);
    await t.db.query("insert into account_users values ($1, $2, 'editor', true)", [account, editor.id]);
    const load = async () => (await loadAccount(backendFor(t, owner), account, owner.id)).data;
    const before = await load();
    const { data, payload } = buildImport(parseImport(JSON.stringify(v1)));
    const replace = (who: typeof owner, name: string, p_data: unknown) =>
      backendFor(t, who).rpc("replace_account_data", { p_account: account, p_name: name, p_data });

    await expect(replace(editor, "A", payload)).rejects.toThrow("forbidden");
    await expect(replace(owner, "B", payload)).rejects.toThrow("name_mismatch");
    const bad = { ...payload, amounts: [{ kind: "expense", id: uuid(), value: 1 }] };
    await expect(replace(owner, "A", bad)).rejects.toThrow("invalid_value");
    expect(await load()).toEqual(before);

    await replace(owner, "A", payload);
    expect(parseImport(JSON.stringify(buildExport(await load())))).toEqual(data);
  });
  it("RTP-05 marks a file saved without the amounts", () => {
    const data = parseImport(JSON.stringify(v5));
    expect(omitsAmounts(JSON.stringify(buildExport(data)))).toBe(false);
    const marked = JSON.stringify(buildExport(data, true));
    expect(omitsAmounts(marked)).toBe(true);
    expect(parseImport(marked)).toEqual(data);
  });
});
