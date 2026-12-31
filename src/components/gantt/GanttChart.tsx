import { format, parseISO } from "date-fns";
import { CriticalPathResult } from "@/lib/criticalPath";
import { DAY_WIDTH, ROW_HEIGHT, dayX, layoutArrows, layoutBars } from "@/lib/ganttLayout";
import { Dependency, Milestone, Task } from "@/types";
import { cn } from "@/lib/utils";

export type GanttRow =
  | { kind: "task"; task: Task; depth: number; color: string }
  | { kind: "phase"; id: string; name: string; depth: number; summary: string; open: boolean }
  | { kind: "milestone"; milestone: Milestone; depth: number; note: string };

type Props = {
  rows: GanttRow[];
  schedule: CriticalPathResult;
  dependencies: Dependency[];
  highlight: boolean; // show the critical path
  selectedId?: string;
  onSelect: (taskId: string) => void;
  onToggle: (phaseId: string) => void;
};

const CRITICAL = "#7c3aed";

export function GanttChart({
  rows,
  schedule,
  dependencies,
  highlight,
  selectedId,
  onSelect,
  onToggle,
}: Props) {
  const ids = rows.map((r) => (r.kind === "task" ? r.task.id : undefined));
  const bars = layoutBars(ids, [...schedule.tasks, ...schedule.finished]);
  const finished = new Set(schedule.finished.map((s) => s.taskId));
  const arrows = layoutArrows(bars, dependencies);
  const scheduled = new Map(schedule.tasks.map((s) => [s.taskId, s]));
  const lastDay = Math.max(
    14,
    ...schedule.tasks.map((s) => s.ef),
    ...schedule.finished.map((s) => s.ef),
    ...rows.flatMap((r) => (r.kind === "milestone" ? [schedule.axis.indexOf(r.milestone.date)] : []))
  );
  const width = dayX(lastDay + 2);
  const height = rows.length * ROW_HEIGHT;
  const days = Array.from({ length: lastDay + 1 }, (_, i) => i + 1).filter((d) => d <= schedule.axis.length);
  const isCritical = (id: string) => highlight && !!scheduled.get(id)?.critical;

  return (
    <div className="flex rounded-lg border border-gray-200 bg-white text-xs">
      <div className="w-32 flex-shrink-0 border-r border-gray-200 sm:w-56">
        <div className="h-8 border-b border-gray-200 px-2 leading-8 font-semibold text-gray-600">タスク</div>
        {rows.map((row) => (
          <div
            key={row.kind === "task" ? row.task.id : row.kind === "phase" ? row.id : row.milestone.id}
            className="flex items-center truncate border-b border-gray-100"
            style={{ height: ROW_HEIGHT, paddingLeft: 8 + row.depth * 12 }}
          >
            {row.kind === "phase" ? (
              <button type="button" aria-expanded={row.open} onClick={() => onToggle(row.id)} className="truncate font-semibold text-gray-700" title={row.summary}>
                {row.open ? "▾" : "▸"} {row.name}
                <span className="ml-1 font-normal text-gray-400">{row.summary}</span>
              </button>
            ) : row.kind === "milestone" ? (
              <span className="truncate text-gray-600" title={row.note}>◆ {row.milestone.name}<span className="ml-1 text-gray-400">{row.note}</span></span>
            ) : (
              <button type="button" onClick={() => onSelect(row.task.id)} title={row.task.title} className={cn("truncate text-left hover:underline", selectedId === row.task.id && "font-bold")}>
                {isCritical(row.task.id) && <span className="mr-1 font-bold text-violet-700">CP</span>}
                {row.task.title}
                {row.task.workStatus === "done" && <span className="ml-1 text-gray-400">完了</span>}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto">
        <svg width={width} height={height + 32} role="img" aria-label="ガントチャート。同じ内容は下の表にあります">
          <defs>
            <marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0 0L7 3.5L0 7z" fill="#6b7280" />
            </marker>
          </defs>
          {days.map((d) => (
            <g key={d}>
              <line x1={dayX(d)} y1={0} x2={dayX(d)} y2={height + 32} stroke="#f3f4f6" />
              {(d - 1) % 5 === 0 && (
                <text x={dayX(d) + 2} y={20} fontSize={10} fill="#6b7280">
                  {format(parseISO(schedule.axis.dateAt(d)), "M/d")}
                </text>
              )}
            </g>
          ))}
          <line x1={0} y1={32} x2={width} y2={32} stroke="#e5e7eb" />
          <g transform="translate(0 32)">
            {arrows.map((a) => (
              <path
                key={`${a.predecessorId}-${a.successorId}`}
                d={a.path}
                fill="none"
                stroke="#6b7280"
                strokeWidth={1}
                markerEnd="url(#arrow)"
                opacity={highlight && !(isCritical(a.predecessorId) && isCritical(a.successorId)) ? 0.3 : 1}
              />
            ))}
            {bars.map((bar) => {
              const row = rows.find((r) => r.kind === "task" && r.task.id === bar.taskId);
              const color = row?.kind === "task" ? row.color : "#6366f1";
              const critical = isCritical(bar.taskId);
              return (
                <g key={bar.taskId} onClick={() => onSelect(bar.taskId)} className="cursor-pointer" opacity={highlight && !critical ? 0.35 : finished.has(bar.taskId) ? 0.5 : 1}>
                  <rect
                    x={bar.x + 1}
                    y={bar.y}
                    width={Math.max(2, bar.width - 2)}
                    height={bar.height}
                    rx={3}
                    fill={color}
                    stroke={critical ? CRITICAL : selectedId === bar.taskId ? "#111827" : "none"}
                    strokeWidth={critical ? 3 : 1.5}
                  />
                </g>
              );
            })}
            {rows.map((row, i) => {
              if (row.kind !== "milestone") return null;
              const x = dayX(schedule.axis.indexOf(row.milestone.date)) + DAY_WIDTH / 2;
              const y = i * ROW_HEIGHT + ROW_HEIGHT / 2;
              return <path key={row.milestone.id} d={`M${x} ${y - 7}L${x + 7} ${y}L${x} ${y + 7}L${x - 7} ${y}z`} fill="#374151" />;
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
