import { usePlannerStore } from "@/store/usePlannerStore";
import { roundHours } from "@/lib/dates";
import { getLeftoverPlacements } from "@/lib/planner";
import { Task, WorkStatus } from "@/types";

const OPTIONS: { value: WorkStatus; label: string }[] = [
  { value: "todo", label: "未着手" },
  { value: "doing", label: "処理中" },
  { value: "done", label: "完了" },
];

// Statuses without a choice of their own yet (from imported files) count as in progress.
const shown = (status: WorkStatus) => (status === "todo" || status === "done" ? status : "doing");

// Changes the status, asking about the days left over when a task is finished.
export function useChangeStatus(today: string) {
  const setWorkStatus = usePlannerStore((s) => s.setWorkStatus);
  return (task: Task, status: WorkStatus) => {
    const leftover = status === "done" ? getLeftoverPlacements(task, today) : [];
    const hours = roundHours(leftover.reduce((s, p) => s + p.hours, 0));
    const removeLeftover =
      leftover.length > 0 &&
      confirm(
        `明日以降の予定が${leftover.length}件（${hours}h）残っています。削除しますか？\n「キャンセル」を選ぶと、予定を残したまま完了にします。`
      );
    setWorkStatus(task.id, status, today, { removeLeftover });
  };
}

export function WorkStatusSelect({ task, today }: { task: Task; today: string }) {
  const changeStatus = useChangeStatus(today);
  const value = shown(task.workStatus);
  const tone = {
    todo: "border-gray-300 bg-white text-gray-600",
    doing: "border-blue-300 bg-blue-50 text-blue-700",
    done: "border-emerald-300 bg-emerald-50 text-emerald-700",
  }[value as "todo" | "doing" | "done"];

  return (
    <select
      aria-label={`${task.title}のステータス`}
      value={value}
      onChange={(e) => changeStatus(task, e.target.value as WorkStatus)}
      className={`h-7 flex-shrink-0 cursor-pointer rounded-md border px-1.5 text-xs font-medium ${tone}`}
    >
      {OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}
