// @vitest-environment happy-dom
// Every data format ever published must still be readable, losing nothing.
// See DATA_COMPATIBILITY.md before changing a fixture: they are records of the past.
import { describe, expect, it } from "vitest";
import v1 from "@/lib/fixtures/schema-v1.json";
import v2 from "@/lib/fixtures/schema-v2.json";
import v3 from "@/lib/fixtures/schema-v3.json";
import v4 from "@/lib/fixtures/schema-v4.json";
import v5 from "@/lib/fixtures/schema-v5.json";
import { buildExport, parseImport, SCHEMA_VERSION } from "@/lib/dataPortability";
import { usePlannerStore } from "./usePlannerStore";

const FIXTURES = [v1, v2, v3, v4, v5];

const withoutHeader = (fixture: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fixture).filter(([k]) => k !== "schemaVersion" && k !== "exportedAt"));

describe("data made by earlier versions", () => {
  it("CMP-01 has a sample of every format, and the newest one names every collection", () => {
    expect(FIXTURES.map((f) => f.schemaVersion)).toEqual(
      Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1)
    );
    expect(Object.keys(withoutHeader(FIXTURES[SCHEMA_VERSION - 1])).sort())
      .toEqual(Object.keys(parseImport(JSON.stringify(v5))).sort());
  });
  it.each(FIXTURES)("CMP-02 reads a version $schemaVersion file without losing a value", (fixture) => {
    expect(parseImport(JSON.stringify(fixture))).toMatchObject(withoutHeader(fixture));
  });
  it.each(FIXTURES)("CMP-03 converts the browser data of version $schemaVersion", async (fixture) => {
    // The browser's own numbering is one behind the file's.
    localStorage.setItem("timebox-planner", JSON.stringify({ state: withoutHeader(fixture), version: fixture.schemaVersion - 1 }));
    await usePlannerStore.persist.rehydrate();
    expect(usePlannerStore.getState()).toMatchObject(withoutHeader(fixture));
  });
  it.each(FIXTURES)("CMP-04 keeps everything through saving and reading again ($schemaVersion)", (fixture) => {
    const read = parseImport(JSON.stringify(fixture));
    expect(parseImport(JSON.stringify(buildExport(read)))).toEqual(read);
  });
});
