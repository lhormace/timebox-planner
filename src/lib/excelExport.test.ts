import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

// Writing a real file is replaced; the rest of the library is used as is.
vi.mock("xlsx", async (original) => ({ ...(await original<typeof import("xlsx")>()) }));
import { buildReportRows, exportProjectReport } from "@/lib/excelExport";
import { examplePlacements, member, task, WED } from "@/lib/testFixtures";

const project = { id: "p1", name: '=HYPERLINK("http://example.com")', color: "#000000" };

describe("report", () => {
  const sheets = buildReportRows(
    project,
    [task({ title: "=1+1", placements: examplePlacements() })],
    [{ ...member("a", 40000), lastName: "+cmd" }],
    WED
  );
  it("XLS-01 has the new columns", () => {
    expect(sheets["タスク一覧"][1].slice(-5)).toEqual([19, 47.5, "", 40, 0]);
  });
  // W-4 of the security test plan.
  it("XLS-02 never writes text as a formula", () => {
    for (const rows of Object.values(sheets)) {
      const sheet = XLSX.utils.aoa_to_sheet<unknown>(rows);
      const cells = Object.entries(sheet).filter(([key]) => !key.startsWith("!"));
      expect(cells.some(([, cell]) => (cell as XLSX.CellObject).f !== undefined)).toBe(false);
    }
  });
  it("XLS-03 writes the three sheets to a file named after the project", () => {
    const write = vi.fn();
    vi.spyOn(XLSX, "writeFile").mockImplementation(write);
    exportProjectReport({ ...project, name: "P" }, [task()], [member("a")]);
    const [book, fileName] = write.mock.calls[0];
    expect(book.SheetNames).toEqual(["概要", "タスク一覧", "メンバー別工数"]);
    expect(fileName).toMatch(/^P_report_\d{8}-\d{4}\.xlsx$/);
  });
});
