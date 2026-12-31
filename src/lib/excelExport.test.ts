import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { buildReportRows } from "@/lib/excelExport";
import { examplePlacements, member, task, WED } from "@/lib/testFixtures";

const project = { id: "p1", name: '=HYPERLINK("http://example.com")', color: "#000000" };

describe("report", () => {
  const sheets = buildReportRows(
    project,
    [task({ title: "=1+1", placements: examplePlacements() })],
    [{ ...member("a", 40000), lastName: "+cmd" }],
    WED
  );
  it("has the new columns", () => {
    expect(sheets["タスク一覧"][1].slice(-5)).toEqual([19, 47.5, "", 40, 0]);
  });
  // W-4 of the security test plan.
  it("never writes text as a formula", () => {
    for (const rows of Object.values(sheets)) {
      const sheet = XLSX.utils.aoa_to_sheet<unknown>(rows);
      const cells = Object.entries(sheet).filter(([key]) => !key.startsWith("!"));
      expect(cells.some(([, cell]) => (cell as XLSX.CellObject).f !== undefined)).toBe(false);
    }
  });
});
