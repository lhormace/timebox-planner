import { emptyContracts } from "@/lib/contracts";
import { describe, expect, it, vi } from "vitest";
import { buildExport, exportFileName, parseImport, SCHEMA_VERSION } from "@/lib/dataPortability";

const data = {
  members: [],
  projects: [],
  teams: [],
  tasks: [],
  settings: { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 },
  baselines: [],
  taskHistory: [],
  dependencies: [],
  phases: [],
  milestones: [],
  ...emptyContracts(),
};

describe("export and import", () => {
  it("IMP-03 refuses text that isn't JSON", () => {
    expect(() => parseImport("{oops")).toThrow("JSONとして読み込めませんでした");
  });
  it.each(["null", "1", '"a"'])("IMP-04 refuses the value %s", (json) => {
    expect(() => parseImport(json)).toThrow("ファイルの形式が不正です");
  });
  it("IMP-05 stamps the version and the time", () => {
    vi.useFakeTimers({ now: new Date("2026-03-02T01:23:45Z") });
    expect(buildExport(data)).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      exportedAt: "2026-03-02T01:23:45.000Z",
    });
    expect(exportFileName()).toBe("timebox-planner-2026-03-02-01-23.json");
    vi.useRealTimers();
  });
});
