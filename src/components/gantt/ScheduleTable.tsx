import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { CriticalPathResult } from "@/lib/criticalPath";
import { getPredecessors, getSuccessors } from "@/lib/dependency";
import { Dependency, Task } from "@/types";

const day = (iso: string) => format(parseISO(iso), "M/d(E)", { locale: ja });

// The chart's content as text.
export function ScheduleTable({
  schedule,
  tasks,
  dependencies,
}: {
  schedule: CriticalPathResult;
  tasks: Task[];
  dependencies: Dependency[];
}) {
  const title = (id: string) => tasks.find((t) => t.id === id)?.title ?? "不明";
  const names = (ids: string[]) => (ids.length === 0 ? "−" : ids.map(title).join("、"));
  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="w-full text-left text-xs whitespace-nowrap">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            {["タスク", "開始", "終了", "余裕日数", "クリティカル", "先行", "後続"].map((h) => (
              <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {schedule.finished.map((s) => (
            <tr key={s.taskId} className="border-t border-gray-100 text-gray-500">
              <td className="px-2 py-1">{title(s.taskId)}</td>
              <td className="px-2 py-1">{day(schedule.axis.dateAt(s.es))}</td>
              <td className="px-2 py-1">{day(schedule.axis.dateAt(s.ef))}</td>
              <td className="px-2 py-1">−</td>
              <td className="px-2 py-1">完了</td>
              <td className="px-2 py-1">{names(getPredecessors(dependencies, s.taskId).map((d) => d.predecessorId))}</td>
              <td className="px-2 py-1">{names(getSuccessors(dependencies, s.taskId).map((d) => d.successorId))}</td>
            </tr>
          ))}
          {schedule.tasks.map((s) => (
            <tr key={s.taskId} className="border-t border-gray-100">
              <td className="px-2 py-1">{title(s.taskId)}{s.external && "（他プロジェクト）"}</td>
              <td className="px-2 py-1">{day(schedule.axis.dateAt(s.es))}</td>
              <td className="px-2 py-1">{day(schedule.axis.dateAt(s.ef))}</td>
              <td className="px-2 py-1">{s.float}</td>
              <td className="px-2 py-1">{s.critical ? "CP" : "−"}</td>
              <td className="px-2 py-1">{names(getPredecessors(dependencies, s.taskId).map((d) => d.predecessorId))}</td>
              <td className="px-2 py-1">{names(getSuccessors(dependencies, s.taskId).map((d) => d.successorId))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
