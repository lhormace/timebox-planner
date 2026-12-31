import { Member, Placement, Task } from "@/types";

// 2026-03-02 is a Monday.
export const MON = "2026-03-02";
export const TUE = "2026-03-03";
export const WED = "2026-03-04";
export const THU = "2026-03-05";
export const FRI = "2026-03-06";

export const member = (id: string, dailyRateJpy?: number): Member => ({
  id,
  lastName: id,
  firstName: "",
  color: "#000000",
  dailyRateJpy,
});

export const task = (patch: Partial<Task> = {}): Task => ({
  id: "t1",
  title: "設計",
  projectId: "p1",
  memberIds: ["a"],
  estimatedHours: 40,
  deadline: FRI,
  placements: [],
  workStatus: "todo",
  priority: "medium",
  tags: [],
  ...patch,
});

// The worked example of the detailed design 2.3.
export const examplePlacements = (): Placement[] => [
  { memberId: "a", date: MON, hours: 8, actualHours: 10 },
  { memberId: "a", date: TUE, hours: 8, actualHours: 9 },
  { memberId: "a", date: WED, hours: 8 },
  { memberId: "a", date: THU, hours: 8 },
  { memberId: "a", date: FRI, hours: 8 },
];
