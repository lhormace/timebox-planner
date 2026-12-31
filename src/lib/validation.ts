import { isIsoDate, roundHours } from "@/lib/dates";
import { Result } from "@/lib/result";
import { Task } from "@/types";

const fail = (message: string) => ({ ok: false as const, message });

export function validateActual(
  tasks: Task[],
  input: { taskId: string; memberId: string; date: string; hours: number },
  today: string
): Result<number> {
  const { taskId, memberId, date, hours } = input;
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return fail("タスクが見つかりません");
  if (task.kind === "partner") return fail("協力会社のタスクには実績を入力できません");
  if (!isIsoDate(date)) return fail("日付を入力してください");
  if (date > today) return fail("未来の日の実績は入力できません");
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) return fail("実績は0〜24hで入力してください");
  if (!Number.isInteger(hours * 4)) return fail("実績は0.25h刻みで入力してください");
  // Everything this member recorded that day, except the value being replaced.
  const others = tasks.reduce(
    (total, t) =>
      total +
      t.placements
        .filter((p) => p.memberId === memberId && p.date === date && t.id !== taskId)
        .reduce((s, p) => s + (p.actualHours ?? 0), 0),
    0
  );
  if (roundHours(others + hours) > 24) return fail("この人のこの日の実績の合計が24hを超えます");
  return { ok: true, value: hours };
}

export function validateProgress(value: string): Result<number | undefined> {
  const trimmed = value.trim();
  if (trimmed === "") return { ok: true, value: undefined };
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 0 || n > 100) return fail("進捗率は0〜100の整数で入力してください");
  return { ok: true, value: n };
}
