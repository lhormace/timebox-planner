import { describe, expect, it } from "vitest";
import {
  canPass,
  checkAcceptance,
  checkReceipt,
  checkSubmission,
  getAcceptanceDays,
  getAcceptanceState,
  getPartnerFinish,
  withPartnerSchedule,
} from "@/lib/acceptance";
import { emptyContracts } from "@/lib/contracts";
import { Defect, Submission } from "@/types/contracts";
import { Task } from "@/types";

const settings = { weekendDays: [0, 6], holidays: [], fiscalYearStartMonth: 4 };
const d = { id: "d1", purchaseOrderId: "o1", taskId: "t1", weight: 1 };
const first: Submission = {
  id: "s1", deliverableId: "d1", round: 1, receivedOn: "2026-06-09",
  testStartedOn: "2026-06-09", judgedOn: "2026-06-12", result: "rejected", resubmitDue: "2026-06-17",
};
const second: Submission = {
  id: "s2", deliverableId: "d1", round: 2, receivedOn: "2026-06-17",
  testStartedOn: "2026-06-17", judgedOn: "2026-06-19", result: "passed",
};
const task: Task = {
  id: "t1", title: "画面", projectId: "p1", kind: "partner", startDate: "2026-06-01",
  deadline: "2026-06-05", estimatedHours: 0, placements: [], workStatus: "todo",
  priority: "medium", tags: [],
};

describe("acceptance", () => {
  it("ACC-01 derives the state from the delivery records", () => {
    const state = (s: Submission[], acceptedOn?: string) => getAcceptanceState({ ...d, acceptedOn }, s);
    const received = { id: "s", deliverableId: "d1", round: 1, receivedOn: "2026-06-09" };
    expect(state([])).toBe("working");
    expect(state([received])).toBe("received");
    expect(state([{ ...received, testStartedOn: "2026-06-10" }])).toBe("testing");
    expect(state([second, first])).toBe("passed");
    expect(state([first])).toBe("rejected");
    expect(state([first], "2026-06-20")).toBe("accepted");
  });

  it("ACC-02 keeps rounds and dates in order", () => {
    expect(checkReceipt(d, [], "2026-06-09").ok).toBe(true);
    expect(checkReceipt(d, [second], "2026-06-20").ok).toBe(false);
    expect(checkReceipt(d, [first], "2026-06-11").ok).toBe(false);
    expect(checkSubmission(first).ok).toBe(true);
    expect(checkSubmission({ ...first, testStartedOn: "2026-06-08" }).ok).toBe(false);
    expect(checkSubmission({ ...first, testStartedOn: undefined }).ok).toBe(false);
    expect(checkSubmission({ ...first, judgedOn: "2026-06-01" }).ok).toBe(false);
    expect(checkSubmission({ ...first, resubmitDue: undefined }).ok).toBe(false);
    expect(checkAcceptance(d, [first, second], "2026-06-19").ok).toBe(true);
    expect(checkAcceptance(d, [first, second], "2026-06-18").ok).toBe(false);
    expect(checkAcceptance(d, [first], "2026-06-30").ok).toBe(false);
  });

  it("ACC-03 blocks passing on critical defects and unfinished test items", () => {
    const cases = [1, 2].map((n) => ({ id: `c${n}`, deliverableId: "d1", title: `項目${n}`, sortOrder: n }));
    const defect = (severity: Defect["severity"], status: Defect["status"]) =>
      ({ id: severity, deliverableId: "d1", submissionId: "s2", severity, status }) as Defect;
    const pass = canPass({
      submission: second,
      cases,
      results: [{ submissionId: "s2", testCaseId: "c1", result: "fail", testedOn: "2026-06-18" }],
      defects: [defect("critical", "fixed"), defect("minor", "open")],
    });
    expect(pass.ok).toBe(false);
    expect(pass.blockers).toHaveLength(3);
    expect(pass.warnings).toHaveLength(1);
    const clean = canPass({ submission: second, cases: [], results: [], defects: [defect("critical", "verified")] });
    expect(clean).toMatchObject({ ok: true, warnings: ["試験の項目がありません"] });
  });

  it("ACC-04 counts late, test and rework days as in the worked example", () => {
    expect(getAcceptanceDays("2026-06-05", [first, second], settings, "2026-06-30")).toEqual({
      lateDays: 2,
      testDays: 5,
      reworkDays: 3,
      rejectedCount: 1,
    });
    expect(getAcceptanceDays("2026-06-05", [], settings, "2026-06-30").lateDays).toBeUndefined();
  });

  it("ACC-05 ends partner work by delivery, deadline or resubmission date", () => {
    expect(getPartnerFinish(task, [], "2026-06-03")).toEqual({ date: "2026-06-05", finished: false });
    expect(getPartnerFinish(task, [], "2026-06-08")).toEqual({ date: "2026-06-08", finished: false });
    expect(getPartnerFinish(task, [first], "2026-06-12")).toEqual({ date: "2026-06-17", finished: false });
    expect(getPartnerFinish(task, [first, second], "2026-06-30")).toEqual({ date: "2026-06-17", finished: true });
  });

  it("ACC-06 gives partner tasks one day per working day for the schedule", () => {
    const data = { ...emptyContracts(), deliverables: [d] };
    const [out] = withPartnerSchedule([task], data, settings, "2026-06-01");
    expect(out.placements.map((p) => p.date)).toEqual(
      ["2026-06-01", "2026-06-02", "2026-06-03", "2026-06-04", "2026-06-05"]
    );
    const [finished] = withPartnerSchedule([task], { ...data, submissions: [second] }, settings, "2026-06-30");
    expect(finished).toMatchObject({ workStatus: "done", completedOn: "2026-06-17" });
    expect(withPartnerSchedule([task], emptyContracts(), settings, "2026-06-01")).toEqual([]);
  });
});
