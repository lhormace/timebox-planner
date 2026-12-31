import { KeyboardEvent } from "react";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { roundHours } from "@/lib/dates";
import { cellKey, Week, WeekError } from "@/lib/timesheet";
import { getProgressPct, getTaskVariance } from "@/lib/variance";
import { Task } from "@/types";

type Props = {
  week: Week;
  tasks: Task[];
  today: string;
  typed: Record<string, string>;
  progress: Record<string, string>;
  errors: WeekError[];
  dayShown: number; // the one column shown on narrow screens
  onType: (key: string, value: string) => void;
  onProgress: (taskId: string, value: string) => void;
};

// Arrow keys and Enter move between the fields.
function move(e: KeyboardEvent<HTMLInputElement>, row: number, col: number) {
  const input = e.currentTarget;
  const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
  const atEnd = input.selectionStart === input.value.length;
  const step: Record<string, [number, number] | undefined> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    Enter: [1, 0],
    ArrowLeft: atStart ? [0, -1] : undefined,
    ArrowRight: atEnd ? [0, 1] : undefined,
  };
  const next = step[e.key];
  if (!next) return;
  const target = input
    .closest("table")
    ?.querySelector<HTMLInputElement>(`input[data-row="${row + next[0]}"][data-col="${col + next[1]}"]:not(:disabled)`);
  if (target) {
    e.preventDefault();
    target.focus();
    target.select();
  }
}

export function WeekTable({ week, tasks, today, typed, progress, errors, dayShown, onType, onProgress }: Props) {
  const valueOf = (taskId: string, date: string, actual?: number) =>
    typed[cellKey(taskId, date)] ?? (actual === undefined ? "" : String(actual));
  const total = (values: string[]) => roundHours(values.reduce((s, v) => s + (Number(v) || 0), 0));
  const column = (i: number) => (i === dayShown ? "" : "hidden sm:table-cell");

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-gray-600">
          <tr>
            <th className="px-2 py-1.5 text-left font-semibold">タスク</th>
            {week.days.map((d, i) => (
              <th key={d} className={"px-1 py-1.5 font-semibold " + column(i)}>
                {format(parseISO(d), "M/d(E)", { locale: ja })}
              </th>
            ))}
            <th className="px-2 py-1.5 font-semibold">週の合計</th>
            <th className="px-2 py-1.5 font-semibold">累計の消化率</th>
            <th className="px-2 py-1.5 font-semibold">進捗率</th>
          </tr>
        </thead>
        <tbody>
          {week.rows.map((row, r) => {
            const task = tasks.find((t) => t.id === row.taskId)!;
            const consumed = getTaskVariance(task, today).consumedPct;
            const rowErrors = errors.filter((e) => e.taskId === row.taskId);
            return (
              <tr key={row.taskId} className="border-t border-gray-100 align-top">
                <th scope="row" className="max-w-52 px-2 py-1 text-left font-medium">
                  <span className="block truncate" title={task.title}>{task.title}</span>
                  {rowErrors.map((e, i) => (
                    <span key={i} role="alert" className="block text-[10px] font-normal text-red-600">
                      {e.date ? format(parseISO(e.date), "M/d", { locale: ja }) + "：" : ""}{e.message}
                    </span>
                  ))}
                </th>
                {row.cells.map((cell, c) => (
                  <td key={cell.date} className={"px-1 py-1 text-center " + column(c)}>
                    <input
                      aria-label={`${task.title} ${cell.date} の実績`}
                      data-row={r}
                      data-col={c}
                      inputMode="decimal"
                      disabled={cell.future}
                      value={valueOf(row.taskId, cell.date, cell.actual)}
                      placeholder={cell.planned > 0 ? String(cell.planned) : ""}
                      onChange={(e) => onType(cellKey(row.taskId, cell.date), e.target.value)}
                      onKeyDown={(e) => move(e, r, c)}
                      className={
                        "h-8 w-14 rounded-md border px-1 text-right placeholder:text-gray-300 disabled:bg-gray-100 " +
                        (rowErrors.some((e) => e.date === cell.date) ? "border-red-500" : "border-gray-300")
                      }
                    />
                  </td>
                ))}
                <td className="px-2 py-2 text-right">{total(row.cells.map((c) => valueOf(row.taskId, c.date, c.actual)))}h</td>
                <td className="px-2 py-2 text-right">{consumed === undefined ? "−" : `${Math.round(consumed)}%`}</td>
                <td className="px-2 py-1 text-center">
                  <input
                    aria-label={`${task.title}の進捗率`}
                    data-row={r}
                    data-col={7}
                    inputMode="numeric"
                    disabled={task.workStatus === "done"}
                    value={task.workStatus === "done" ? "100" : (progress[row.taskId] ?? getProgressPct(task) ?? "")}
                    onChange={(e) => onProgress(row.taskId, e.target.value)}
                    onKeyDown={(e) => move(e, r, 7)}
                    className="h-8 w-14 rounded-md border border-gray-300 px-1 text-right disabled:bg-gray-100"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot className="border-t border-gray-200 bg-gray-50">
          <tr>
            <th scope="row" className="px-2 py-1.5 text-left font-semibold">1日の合計</th>
            {week.days.map((d, c) => (
              <td key={d} className={"px-1 py-1.5 text-center " + column(c)}>
                {total(week.rows.map((row) => valueOf(row.taskId, d, row.cells[c].actual)))}h
              </td>
            ))}
            <td className="px-2 py-1.5 text-right font-semibold">
              {total(week.rows.flatMap((row) => row.cells.map((c) => valueOf(row.taskId, c.date, c.actual))))}h
            </td>
            <td colSpan={2} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
