export type Member = {
  id: string;
  lastName: string;
  firstName: string;
  company?: string;
  department?: string;
  // 役職 — job title/position, shown alongside the member's name.
  title?: string;
  teamId?: string;
  color: string;
  // Cost basis for project cost roll-ups (人日単価).
  dailyRateJpy?: number;
  // Set instead of deleting a member who has placements, so recorded work
  // is kept. Archived members are hidden from the grid and pickers.
  archivedAt?: string; // YYYY-MM-DD
  // Unset means 8h a day, fully available, no time off.
  dailyHours?: number; // 0.25-24
  allocationPct?: number; // 0-100, share of the day for this account's work
  timeOff?: { date: string; hours: number }[];
};

export type Team = {
  id: string;
  name: string;
  color: string;
};

export type Project = {
  id: string;
  name: string;
  color: string;
  // Optional PMP-style project definition fields.
  charter?: string;
  startDate?: string; // ISO date string YYYY-MM-DD
  endDate?: string;   // ISO date string YYYY-MM-DD
  // 受注金額・予算 — compared against roll-up cost for margin/break-even.
  budgetJpy?: number;
  // 目標利益率（%）— the margin-rate threshold the break-even check is
  // measured against, instead of a plain cost <= budget (0%) comparison.
  targetMarginRate?: number;
  // A finished project: kept for its records, hidden from everyday lists.
  closedOn?: string; // YYYY-MM-DD
};

export type TaskTexture = "none" | "stripes" | "dots" | "grid";

export type WorkStatus = "todo" | "doing" | "review" | "done" | "on_hold";
export type Priority = "high" | "medium" | "low";

export type Task = {
  id: string;
  title: string;
  projectId: string;
  // Empty/unset when the task is created — members are assigned later, once
  // ownership is decided. A task can have more than one assignee, each
  // working their own hours against the shared estimatedHours total.
  memberIds?: string[];
  estimatedHours: number;
  deadline: string; // ISO date string YYYY-MM-DD
  placements: Placement[];
  // Randomized at creation so tasks within the same project stay visually
  // distinguishable on the grid; editable afterwards.
  color?: string;
  texture?: TaskTexture;
  // Hand-entered progress (integer 0-100). Unset and 0 are different things.
  progressPct?: number;
  workStatus: WorkStatus;
  completedOn?: string; // YYYY-MM-DD
  priority: Priority;
  description?: string;
  tags: string[];
  reminderDaysBefore?: number[];
  phaseId?: string;
  // A partner company's deliverable: no assignees, placements or actuals.
  kind?: "partner";
  startDate?: string; // set for partner tasks
};

// A placement is one "block" on the grid: member × day × hours
export type Placement = {
  memberId: string;
  date: string;   // YYYY-MM-DD
  hours: number;  // planned hours, 0 <= hours <= 24; 0 = unplanned work
  // Actual hours worked, entered after the fact — left unset until someone
  // records it. Used to compute planned-vs-actual variance.
  actualHours?: number;
};

// Company-specific calendar rules — what counts as a non-working day and
// when the fiscal year begins vary by organization, so both are configurable
// rather than hardcoded.
export type PlannerSettings = {
  // Day-of-week indices (0 = Sunday .. 6 = Saturday) treated as weekend.
  weekendDays: number[];
  // Extra non-working dates (ISO YYYY-MM-DD), e.g. public holidays.
  holidays: string[];
  // 1-12; the calendar month the fiscal year starts on (e.g. 4 = April).
  fiscalYearStartMonth: number;
  // Days before a deadline to be reminded; unset means 3 days before and on the day.
  reminderDaysBefore?: number[];
};

// A frozen copy of a project's plan, to compare later plans against.
export type Baseline = {
  id: string;
  projectId: string;
  name: string;
  reason?: string; // required from the second one on
  savedOn: string;
  plannedCost?: number;
  costIncomplete: boolean; // some assignees had no rate
  tasks: {
    taskId: string;
    title: string;
    estimatedHours: number;
    deadline: string;
    plannedByDate: Record<string, number>;
  }[];
};

// The values of a task as of a day, kept whenever they change.
export type TaskHistory = {
  taskId: string;
  date: string;
  progressPct?: number; // 100 once done
  done?: boolean;
  estimatedHours: number;
  deadline: string;
};

// The successor starts after the predecessor ends, plus lagDays working days.
export type Dependency = {
  predecessorId: string;
  successorId: string;
  lagDays: number; // -1 allows the same day
};

// Two levels at most: a phase with a parent can't be a parent.
export type Phase = {
  id: string;
  projectId: string;
  parentId?: string;
  name: string;
  sortOrder: number;
};

export type MilestoneKind = "internal" | "delivery" | "acceptance";

export type Milestone = {
  id: string;
  projectId: string;
  phaseId?: string;
  name: string;
  date: string;
  kind: MilestoneKind;
  // Wait only for the tasks whose deadline is on or before the date.
  dueOnly?: boolean;
  completedOn?: string;
};
