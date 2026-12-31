// Orders from customers, orders to partner companies, and acceptance.
// Amounts are whole yen; reductions are negative.
export type Partner = { id: string; name: string; archivedAt?: string };

export type SalesContract = {
  projectId: string; // one per project
  clientName: string;
  amount?: number;
  orderedOn?: string;
  deliveryDue: string;
  acceptanceDue?: string;
  acceptedOn?: string;
  paymentDue?: string;
};

export type OrderKind = "fixed" | "quasi_mandate"; // 請負 / 準委任
export type OrderStatus = "draft" | "ordered" | "closed" | "cancelled";

export type PurchaseOrder = {
  id: string;
  projectId: string;
  partnerId: string;
  title: string;
  scope?: string;
  kind: OrderKind;
  status: OrderStatus;
  amount?: number;
  settledAmount?: number; // set when cancelled
  orderedOn?: string;
  termsNotifiedOn?: string;
  startDate: string;
  dueDate: string;
  plannedHours?: number; // required for quasi_mandate
};

export type MonthlyReport = {
  id: string;
  purchaseOrderId: string;
  month: string; // YYYY-MM-01
  hours: number; // the company's total
  amount?: number;
};

export type Deliverable = {
  id: string;
  purchaseOrderId: string;
  taskId: string;
  testTaskId?: string;
  weight: number;
  acceptedOn?: string;
};

export type Submission = {
  id: string;
  deliverableId: string;
  round: number;
  receivedOn: string;
  testStartedOn?: string;
  judgedOn?: string;
  result?: "passed" | "rejected";
  resubmitDue?: string;
  note?: string;
};

export type TestCase = { id: string; deliverableId: string; title: string; sortOrder: number };

export type TestResult = {
  submissionId: string;
  testCaseId: string;
  result: "pass" | "fail" | "blocked";
  testedOn: string;
  memberId?: string;
};

export type DefectSeverity = "critical" | "major" | "minor";
export type DefectCause = "partner" | "own" | "spec_change" | "undecided";
export type DefectStatus = "open" | "fixed" | "verified" | "wont_fix";

export type Defect = {
  id: string;
  deliverableId: string;
  submissionId: string;
  testCaseId?: string;
  title: string;
  description?: string;
  severity: DefectSeverity;
  cause: DefectCause;
  status: DefectStatus;
  ownerId?: string;
  dueOn?: string;
  createdOn: string;
  closedOn?: string;
};

export type ChangeStatus = "proposed" | "negotiating" | "agreed" | "rejected";

export type ChangeOrder = {
  id: string;
  projectId: string;
  side: "client" | "partner";
  purchaseOrderId?: string; // partner side only
  clientChangeId?: string; // partner side only
  title: string;
  reason?: string;
  amountDelta?: number;
  newDueDate?: string;
  status: ChangeStatus;
  agreedOn?: string;
};

export type ExpenseCategory = "license" | "equipment" | "travel" | "other";

export type Expense = {
  id: string;
  projectId: string;
  category: ExpenseCategory;
  title: string;
  amount?: number;
  date: string;
  confirmed: boolean;
};

export type ContractData = {
  partners: Partner[];
  salesContracts: SalesContract[];
  purchaseOrders: PurchaseOrder[];
  monthlyReports: MonthlyReport[];
  deliverables: Deliverable[];
  submissions: Submission[];
  testCases: TestCase[];
  testResults: TestResult[];
  defects: Defect[];
  changeOrders: ChangeOrder[];
  expenses: Expense[];
};
