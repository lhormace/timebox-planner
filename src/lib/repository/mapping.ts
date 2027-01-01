// The app's data ⇄ the rows of supabase/migrations/. No network code here.
import { PlannerData } from "@/lib/dataPortability";
import { MonthlyReport } from "@/types/contracts";

export type Row = Record<string, unknown>;
export type AmountKind = "sales" | "purchase" | "settlement" | "monthly" | "change" | "expense" | "baseline";

// Parents before children. Rows are deleted in the reverse order.
export const TABLES = {
  teams: ["id"],
  members: ["id"],
  member_time_off: ["member_id", "date"],
  projects: ["id"],
  phases: ["id"],
  milestones: ["id"],
  tasks: ["id"],
  task_assignees: ["task_id", "member_id"],
  placements: ["task_id", "member_id", "date"],
  task_dependencies: ["predecessor_id", "successor_id"],
  partners: ["id"],
  sales_contracts: ["project_id"],
  purchase_orders: ["id"],
  monthly_reports: ["id"],
  deliverables: ["id"],
  submissions: ["id"],
  test_cases: ["id"],
  test_results: ["submission_id", "test_case_id"],
  defects: ["id"],
  change_orders: ["id"],
  expenses: ["id"],
  baselines: ["id"],
} as const;
export type TableName = keyof typeof TABLES;
export const TABLE_NAMES = Object.keys(TABLES) as TableName[];

export type Rows = Record<TableName, Row[]>;
export type Money = {
  rates: Map<string, number>; // by member
  budgets: Map<string, { budgetJpy?: number; targetMarginRate?: number }>; // by project
  amounts: Map<string, number>; // by `${kind}:${id}`
};
export type ServerData = { account: Row; rows: Rows & { task_history: Row[] }; money: Money };

const orNull = <T>(v: T | undefined) => v ?? null;

export function toAccount(data: PlannerData): Row {
  const s = data.settings;
  return {
    weekend_days: s.weekendDays,
    holidays: s.holidays,
    fiscal_year_start_month: s.fiscalYearStartMonth,
    reminder_days_before: s.reminderDaysBefore ?? [3, 0],
  };
}

export function toRows(data: PlannerData): Rows {
  // A reference left behind by a deletion would be refused by the database.
  const known = (list: { id: string }[]) => {
    const ids = new Set(list.map((x) => x.id));
    return (id: string | undefined) => (id && ids.has(id) ? id : null);
  };
  const team = known(data.teams);
  const phase = known(data.phases);
  const task = known(data.tasks);
  const member = known(data.members);
  const testCase = known(data.testCases);
  const change = known(data.changeOrders);
  const deliverableOf = new Map(data.submissions.map((s) => [s.id, s.deliverableId]));

  return {
    teams: data.teams.map((t, i) => ({ id: t.id, name: t.name, color: t.color, sort_order: i })),
    members: data.members.map((m, i) => ({
      id: m.id, team_id: team(m.teamId), last_name: m.lastName, first_name: m.firstName,
      company: orNull(m.company), department: orNull(m.department), title: orNull(m.title), color: m.color,
      sort_order: i, archived_at: orNull(m.archivedAt), daily_hours: m.dailyHours ?? 8,
      allocation_pct: m.allocationPct ?? 100,
    })),
    member_time_off: data.members.flatMap((m) =>
      (m.timeOff ?? []).map((o) => ({ member_id: m.id, date: o.date, hours: o.hours }))),
    projects: data.projects.map((p, i) => ({
      id: p.id, name: p.name, color: p.color, charter: orNull(p.charter), start_date: orNull(p.startDate || undefined),
      end_date: orNull(p.endDate || undefined), closed_on: orNull(p.closedOn), sort_order: i,
    })),
    phases: data.phases.map((p) => ({
      id: p.id, project_id: p.projectId, parent_id: phase(p.parentId), name: p.name, sort_order: p.sortOrder,
    })),
    milestones: data.milestones.map((m) => ({
      id: m.id, project_id: m.projectId, phase_id: phase(m.phaseId), name: m.name, date: m.date, kind: m.kind,
      due_only: m.dueOnly ?? false, completed_on: orNull(m.completedOn),
    })),
    tasks: data.tasks.map((t) => ({
      id: t.id, project_id: t.projectId, phase_id: phase(t.phaseId), kind: t.kind ?? "internal", title: t.title,
      description: orNull(t.description), estimated_hours: t.estimatedHours, progress_pct: orNull(t.progressPct),
      start_date: orNull(t.startDate), deadline: t.deadline, work_status: t.workStatus,
      completed_on: orNull(t.completedOn), priority: t.priority, tags: t.tags,
      reminder_days_before: orNull(t.reminderDaysBefore), color: orNull(t.color), texture: orNull(t.texture),
    })),
    task_assignees: data.tasks.flatMap((t) =>
      (t.memberIds ?? []).filter((id) => member(id)).map((id) => ({ task_id: t.id, member_id: id }))),
    placements: data.tasks.flatMap((t) =>
      t.placements.map((p) => ({
        task_id: t.id, member_id: p.memberId, date: p.date, hours: p.hours, actual_hours: orNull(p.actualHours),
      }))),
    task_dependencies: data.dependencies.map((d) => ({
      predecessor_id: d.predecessorId, successor_id: d.successorId, lag_days: d.lagDays,
    })),
    partners: data.partners.map((p) => ({ id: p.id, name: p.name, archived_at: orNull(p.archivedAt) })),
    sales_contracts: data.salesContracts.map((c) => ({
      project_id: c.projectId, client_name: c.clientName, ordered_on: orNull(c.orderedOn), delivery_due: c.deliveryDue,
      acceptance_due: orNull(c.acceptanceDue), accepted_on: orNull(c.acceptedOn), payment_due: orNull(c.paymentDue),
    })),
    purchase_orders: data.purchaseOrders.map((o) => ({
      id: o.id, project_id: o.projectId, partner_id: o.partnerId, title: o.title, scope: orNull(o.scope), kind: o.kind,
      status: o.status, ordered_on: orNull(o.orderedOn), terms_notified_on: orNull(o.termsNotifiedOn),
      start_date: o.startDate, due_date: o.dueDate, planned_hours: orNull(o.plannedHours),
    })),
    monthly_reports: data.monthlyReports.map((r) => ({
      id: r.id, purchase_order_id: r.purchaseOrderId, month: r.month, hours: r.hours,
    })),
    deliverables: data.deliverables.map((d) => ({
      id: d.id, purchase_order_id: d.purchaseOrderId, task_id: d.taskId, test_task_id: task(d.testTaskId),
      weight: d.weight, accepted_on: orNull(d.acceptedOn),
    })),
    submissions: data.submissions.map((s) => ({
      id: s.id, deliverable_id: s.deliverableId, round: s.round, received_on: s.receivedOn,
      test_started_on: orNull(s.testStartedOn), judged_on: orNull(s.judgedOn), result: orNull(s.result),
      resubmit_due: orNull(s.resubmitDue), note: orNull(s.note),
    })),
    test_cases: data.testCases.map((c) => ({
      id: c.id, deliverable_id: c.deliverableId, title: c.title, sort_order: c.sortOrder,
    })),
    test_results: data.testResults.map((r) => ({
      deliverable_id: deliverableOf.get(r.submissionId), submission_id: r.submissionId, test_case_id: r.testCaseId,
      result: r.result, tested_on: r.testedOn, member_id: member(r.memberId),
    })),
    defects: data.defects.map((d) => ({
      id: d.id, deliverable_id: d.deliverableId, submission_id: d.submissionId, test_case_id: testCase(d.testCaseId),
      title: d.title, description: orNull(d.description), severity: d.severity, cause: d.cause, status: d.status,
      owner_id: member(d.ownerId), due_on: orNull(d.dueOn), created_on: d.createdOn, closed_on: orNull(d.closedOn),
    })),
    change_orders: data.changeOrders.map((c) => ({
      id: c.id, project_id: c.projectId, side: c.side, purchase_order_id: orNull(c.purchaseOrderId),
      client_change_id: change(c.clientChangeId), title: c.title, reason: orNull(c.reason),
      new_due_date: orNull(c.newDueDate), status: c.status, agreed_on: orNull(c.agreedOn),
    })),
    expenses: data.expenses.map((e) => ({
      id: e.id, project_id: e.projectId, category: e.category, title: e.title, date: e.date, confirmed: e.confirmed,
    })),
    baselines: data.baselines.map((b) => ({
      id: b.id, project_id: b.projectId, name: b.name, reason: orNull(b.reason), saved_on: b.savedOn,
      cost_incomplete: b.costIncomplete, tasks: b.tasks,
    })),
  };
}

export function toMoney(data: PlannerData): Money {
  const money: Money = { rates: new Map(), budgets: new Map(), amounts: new Map() };
  const add = (kind: AmountKind, id: string, value: number | undefined) => {
    if (value !== undefined) money.amounts.set(`${kind}:${id}`, value);
  };
  for (const m of data.members) if (m.dailyRateJpy !== undefined) money.rates.set(m.id, m.dailyRateJpy);
  for (const p of data.projects) {
    if (p.budgetJpy === undefined && p.targetMarginRate === undefined) continue;
    money.budgets.set(p.id, JSON.parse(JSON.stringify({ budgetJpy: p.budgetJpy, targetMarginRate: p.targetMarginRate })));
  }
  data.salesContracts.forEach((c) => add("sales", c.projectId, c.amount));
  data.purchaseOrders.forEach((o) => {
    add("purchase", o.id, o.amount);
    add("settlement", o.id, o.settledAmount);
  });
  data.monthlyReports.forEach((r) => add("monthly", r.id, r.amount));
  data.changeOrders.forEach((c) => add("change", c.id, c.amountDelta));
  data.expenses.forEach((e) => add("expense", e.id, e.amount));
  data.baselines.forEach((b) => add("baseline", b.id, b.plannedCost));
  return money;
}

// Leaves out what the database holds as null.
function compact<T>(value: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined)) as T;
}

export function fromServer({ account, rows, money }: ServerData): PlannerData {
  // Rows are read with snake_case names; `any` stops at this boundary.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const all = <T>(list: Row[], convert: (r: any) => Record<string, unknown>) =>
    list.map((r) => compact<T>(convert(r)));
  const ordered = (list: Row[]) =>
    [...list].sort((a: any, b: any) => a.sort_order - b.sort_order || String(a.id).localeCompare(String(b.id)));
  const amount = (kind: AmountKind, id: string) => money.amounts.get(`${kind}:${id}`);

  return {
    settings: compact({
      weekendDays: account.weekend_days as number[],
      holidays: account.holidays as string[],
      fiscalYearStartMonth: account.fiscal_year_start_month as number,
      reminderDaysBefore:
        String(account.reminder_days_before) === "3,0" ? undefined : (account.reminder_days_before as number[]),
    }),
    teams: all(ordered(rows.teams), (r) => ({ id: r.id, name: r.name, color: r.color })),
    members: all(ordered(rows.members), (r) => {
      const off = rows.member_time_off
        .filter((o) => o.member_id === r.id)
        .map((o) => ({ date: o.date as string, hours: o.hours as number }))
        .sort((a, b) => a.date.localeCompare(b.date));
      return {
        id: r.id, teamId: r.team_id, lastName: r.last_name, firstName: r.first_name, company: r.company,
        department: r.department, title: r.title, color: r.color, archivedAt: r.archived_at,
        dailyHours: r.daily_hours === 8 ? undefined : r.daily_hours,
        allocationPct: r.allocation_pct === 100 ? undefined : r.allocation_pct, timeOff: off.length ? off : undefined,
        dailyRateJpy: money.rates.get(r.id),
      };
    }),
    projects: all(ordered(rows.projects), (r) => ({
      id: r.id, name: r.name, color: r.color, charter: r.charter, startDate: r.start_date, endDate: r.end_date,
      closedOn: r.closed_on, ...money.budgets.get(r.id),
    })),
    phases: all(ordered(rows.phases), (r) => ({
      id: r.id, projectId: r.project_id, parentId: r.parent_id, name: r.name, sortOrder: r.sort_order,
    })),
    milestones: all(rows.milestones, (r) => ({
      id: r.id, projectId: r.project_id, phaseId: r.phase_id, name: r.name, date: r.date, kind: r.kind,
      dueOnly: r.due_only || undefined, completedOn: r.completed_on,
    })),
    tasks: all(rows.tasks, (r) => ({
      id: r.id, projectId: r.project_id, phaseId: r.phase_id, kind: r.kind === "partner" ? "partner" : undefined,
      title: r.title, description: r.description, estimatedHours: r.estimated_hours, progressPct: r.progress_pct,
      startDate: r.start_date, deadline: r.deadline, workStatus: r.work_status, completedOn: r.completed_on,
      priority: r.priority, tags: r.tags, reminderDaysBefore: r.reminder_days_before, color: r.color,
      texture: r.texture,
      memberIds: rows.task_assignees.filter((a) => a.task_id === r.id).map((a) => a.member_id),
      placements: rows.placements
        .filter((p) => p.task_id === r.id)
        .map((p) => compact({ memberId: p.member_id, date: p.date, hours: p.hours, actualHours: p.actual_hours })),
    })),
    dependencies: all(rows.task_dependencies, (r) => ({
      predecessorId: r.predecessor_id, successorId: r.successor_id, lagDays: r.lag_days,
    })),
    partners: all(rows.partners, (r) => ({ id: r.id, name: r.name, archivedAt: r.archived_at })),
    salesContracts: all(rows.sales_contracts, (r) => ({
      projectId: r.project_id, clientName: r.client_name, amount: amount("sales", r.project_id),
      orderedOn: r.ordered_on, deliveryDue: r.delivery_due, acceptanceDue: r.acceptance_due,
      acceptedOn: r.accepted_on, paymentDue: r.payment_due,
    })),
    purchaseOrders: all(rows.purchase_orders, (r) => ({
      id: r.id, projectId: r.project_id, partnerId: r.partner_id, title: r.title, scope: r.scope, kind: r.kind,
      status: r.status, amount: amount("purchase", r.id), settledAmount: amount("settlement", r.id),
      orderedOn: r.ordered_on, termsNotifiedOn: r.terms_notified_on, startDate: r.start_date, dueDate: r.due_date,
      plannedHours: r.planned_hours,
    })),
    monthlyReports: all<MonthlyReport>(rows.monthly_reports, (r) => ({
      id: r.id, purchaseOrderId: r.purchase_order_id, month: r.month, hours: r.hours, amount: amount("monthly", r.id),
    })),
    deliverables: all(rows.deliverables, (r) => ({
      id: r.id, purchaseOrderId: r.purchase_order_id, taskId: r.task_id, testTaskId: r.test_task_id,
      weight: r.weight, acceptedOn: r.accepted_on,
    })),
    submissions: all(rows.submissions, (r) => ({
      id: r.id, deliverableId: r.deliverable_id, round: r.round, receivedOn: r.received_on,
      testStartedOn: r.test_started_on, judgedOn: r.judged_on, result: r.result, resubmitDue: r.resubmit_due,
      note: r.note,
    })),
    testCases: all(ordered(rows.test_cases), (r) => ({
      id: r.id, deliverableId: r.deliverable_id, title: r.title, sortOrder: r.sort_order,
    })),
    testResults: all(rows.test_results, (r) => ({
      submissionId: r.submission_id, testCaseId: r.test_case_id, result: r.result, testedOn: r.tested_on,
      memberId: r.member_id,
    })),
    defects: all(rows.defects, (r) => ({
      id: r.id, deliverableId: r.deliverable_id, submissionId: r.submission_id, testCaseId: r.test_case_id,
      title: r.title, description: r.description, severity: r.severity, cause: r.cause, status: r.status,
      ownerId: r.owner_id, dueOn: r.due_on, createdOn: r.created_on, closedOn: r.closed_on,
    })),
    changeOrders: all(rows.change_orders, (r) => ({
      id: r.id, projectId: r.project_id, side: r.side, purchaseOrderId: r.purchase_order_id,
      clientChangeId: r.client_change_id, title: r.title, reason: r.reason, amountDelta: amount("change", r.id),
      newDueDate: r.new_due_date, status: r.status, agreedOn: r.agreed_on,
    })),
    expenses: all(rows.expenses, (r) => ({
      id: r.id, projectId: r.project_id, category: r.category, title: r.title, amount: amount("expense", r.id),
      date: r.date, confirmed: r.confirmed,
    })),
    baselines: all(rows.baselines, (r) => ({
      id: r.id, projectId: r.project_id, name: r.name, reason: r.reason, savedOn: r.saved_on,
      plannedCost: amount("baseline", r.id), costIncomplete: r.cost_incomplete, tasks: r.tasks,
    })),
    taskHistory: all(rows.task_history, (r) => ({
      taskId: r.task_id, date: r.date, progressPct: r.progress_pct, done: r.done || undefined,
      estimatedHours: r.estimated_hours, deadline: r.deadline,
    })),
  } as unknown as PlannerData;
}
