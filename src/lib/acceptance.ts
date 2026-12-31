import { addDays, format, parseISO } from "date-fns";
import { isIsoDate } from "@/lib/dates";
import { Result } from "@/lib/result";
import { countWorkingDays } from "@/lib/workingDays";
import { isNonWorkingDay } from "@/lib/calendar";
import { PlannerSettings, Task } from "@/types";
import {
  ContractData,
  Defect,
  Deliverable,
  Submission,
  TestCase,
  TestResult,
} from "@/types/contracts";

export type AcceptanceState =
  | "working"
  | "received"
  | "testing"
  | "passed"
  | "rejected"
  | "accepted";

export const ACCEPTANCE_LABEL: Record<AcceptanceState, string> = {
  working: "作業中",
  received: "納品済み",
  testing: "受け入れ試験中",
  passed: "合格",
  rejected: "差し戻し",
  accepted: "検収済み",
};

export const roundsOf = (submissions: Submission[], deliverableId: string) =>
  submissions.filter((s) => s.deliverableId === deliverableId).sort((a, b) => a.round - b.round);

// Derived from the records, so the state can't disagree with them.
export function getAcceptanceState(d: Deliverable, submissions: Submission[]): AcceptanceState {
  if (d.acceptedOn) return "accepted";
  const last = roundsOf(submissions, d.id).at(-1);
  if (!last) return "working";
  if (last.result) return last.result;
  return last.testStartedOn ? "testing" : "received";
}

const fail = (message: string): Result<void> => ({ ok: false, message });
const ok: Result<void> = { ok: true, value: undefined };

// A new round is only possible after a rejection.
export function checkReceipt(
  d: Deliverable,
  submissions: Submission[],
  receivedOn: string
): Result<void> {
  if (!isIsoDate(receivedOn)) return fail("受領日を入力してください");
  const state = getAcceptanceState(d, submissions);
  if (state !== "working" && state !== "rejected") {
    return fail("差し戻しのあとでだけ、次の納品を登録できます");
  }
  const last = roundsOf(submissions, d.id).at(-1);
  if (last?.judgedOn && receivedOn < last.judgedOn) return fail("受領日は前の回の判定日以降にしてください");
  return ok;
}

export function checkSubmission(s: Submission): Result<void> {
  if (s.testStartedOn && s.testStartedOn < s.receivedOn) return fail("試験の開始は受領日以降にしてください");
  if (s.result) {
    if (!s.testStartedOn) return fail("先に試験の開始日を入力してください");
    if (!s.judgedOn) return fail("判定日を入力してください");
    if (s.judgedOn < s.testStartedOn) return fail("判定日は試験の開始日以降にしてください");
    if (s.result === "rejected" && !s.resubmitDue) return fail("再納品の予定日を入力してください");
  }
  return ok;
}

const isUnresolved = (d: Defect) => d.status === "open" || d.status === "fixed";

export function canPass(input: {
  submission: Submission;
  cases: TestCase[];
  results: TestResult[];
  defects: Defect[];
}): { ok: boolean; blockers: string[]; warnings: string[] } {
  const { submission } = input;
  const cases = input.cases.filter((c) => c.deliverableId === submission.deliverableId);
  const defects = input.defects.filter(
    (d) => d.deliverableId === submission.deliverableId && isUnresolved(d)
  );
  const resultOf = (caseId: string) =>
    input.results.find((r) => r.submissionId === submission.id && r.testCaseId === caseId)?.result;

  const blockers: string[] = [];
  const critical = defects.filter((d) => d.severity === "critical").length;
  if (critical > 0) blockers.push(`重大な不具合が${critical}件残っています`);
  const failed = cases.filter((c) => resultOf(c.id) === "fail").length;
  if (failed > 0) blockers.push(`不合格の項目が${failed}件あります`);
  const untested = cases.filter((c) => [undefined, "blocked"].includes(resultOf(c.id))).length;
  if (untested > 0) blockers.push(`未実施の項目が${untested}件あります`);

  const warnings: string[] = [];
  if (defects.length > critical) warnings.push(`重大でない不具合が${defects.length - critical}件残っています`);
  if (cases.length === 0) warnings.push("試験の項目がありません");
  return { ok: blockers.length === 0, blockers, warnings };
}

export function checkAcceptance(
  d: Deliverable,
  submissions: Submission[],
  acceptedOn: string
): Result<void> {
  if (!isIsoDate(acceptedOn)) return fail("検収日を入力してください");
  if (getAcceptanceState(d, submissions) !== "passed") return fail("合格した成果物だけ検収できます");
  const judgedOn = roundsOf(submissions, d.id).at(-1)?.judgedOn;
  if (judgedOn && acceptedOn < judgedOn) return fail("検収日は判定日以降にしてください");
  return ok;
}

// Days are working days moved between two dates; the same day is 0.
export function getAcceptanceDays(
  dueDate: string,
  submissions: Submission[],
  settings: PlannerSettings,
  today: string
): { lateDays?: number; testDays: number; reworkDays: number; rejectedCount: number } {
  const rounds = [...submissions].sort((a, b) => a.round - b.round);
  const between = (from: string, to: string) => Math.max(0, countWorkingDays(from, to, settings));
  let testDays = 0;
  let reworkDays = 0;
  rounds.forEach((s, i) => {
    testDays += between(s.receivedOn, s.judgedOn ?? today);
    if (s.result === "rejected" && s.judgedOn) {
      reworkDays += between(s.judgedOn, rounds[i + 1]?.receivedOn ?? today);
    }
  });
  return {
    lateDays: rounds[0] ? countWorkingDays(dueDate, rounds[0].receivedOn, settings) : undefined,
    testDays,
    reworkDays,
    rejectedCount: rounds.filter((s) => s.result === "rejected").length,
  };
}

// When the partner's part of the work ends, for dependencies and the Gantt.
export function getPartnerFinish(
  task: Task,
  submissions: Submission[],
  today: string
): { date: string; finished: boolean } {
  const last = [...submissions].sort((a, b) => a.round - b.round).at(-1);
  const orToday = (date: string) => (date < today ? today : date);
  if (!last) return { date: orToday(task.deadline), finished: false };
  if (last.result === "rejected") {
    return { date: orToday(last.resubmitDue ?? task.deadline), finished: false };
  }
  return { date: last.receivedOn, finished: true };
}

// Partner tasks have no placements. For schedule calculations they are given
// one per working day of their period, so that code needs no special case.
export function withPartnerSchedule(
  tasks: Task[],
  data: Pick<ContractData, "deliverables" | "submissions" | "purchaseOrders">,
  settings: PlannerSettings,
  today: string
): Task[] {
  return tasks.flatMap((task) => {
    if (task.kind !== "partner") return [task];
    const deliverable = data.deliverables.find((d) => d.taskId === task.id);
    if (!deliverable) return [];
    const order = data.purchaseOrders.find((o) => o.id === deliverable.purchaseOrderId);
    if (order?.status === "cancelled") return [];
    const { date: end, finished } = getPartnerFinish(
      task,
      roundsOf(data.submissions, deliverable.id),
      today
    );
    const days: string[] = [];
    let day = task.startDate && task.startDate < end ? task.startDate : end;
    while (day <= end) {
      if (!isNonWorkingDay(parseISO(day), settings)) days.push(day);
      day = format(addDays(parseISO(day), 1), "yyyy-MM-dd");
    }
    if (days.length === 0) days.push(end);
    return [
      {
        ...task,
        workStatus: finished ? ("done" as const) : task.workStatus,
        completedOn: finished ? end : task.completedOn,
        placements: days.map((date) => ({ memberId: "", date, hours: 1 })),
      },
    ];
  });
}
