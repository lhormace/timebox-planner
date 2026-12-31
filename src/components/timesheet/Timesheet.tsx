"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { toIsoDate } from "@/lib/dates";
import { getMemberFullName } from "@/lib/member";
import {
  ActualEdit,
  buildWeek,
  fillFromPlan,
  shiftWeek,
  WeekError,
  weekStartOf,
} from "@/lib/timesheet";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button } from "@/components/ui/button";
import { WeekTable } from "@/components/timesheet/WeekTable";

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

export function Timesheet() {
  const { tasks, members, projects, saveWeek } = usePlannerStore();
  const router = useRouter();
  const today = toIsoDate(new Date());
  const active = members.filter((m) => !m.archivedAt);
  const [memberId, setMemberId] = useState(active[0]?.id ?? "");
  const [weekStart, setWeekStart] = useState(weekStartOf(today));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState<string[]>([]);
  const [errors, setErrors] = useState<WeekError[]>([]);
  const [saved, setSaved] = useState(false);
  const [dayShown, setDayShown] = useState(() => (new Date().getDay() + 6) % 7);

  const closed = new Set(projects.filter((p) => p.closedOn).map((p) => p.id));
  const open = tasks.filter((t) => !closed.has(t.projectId));
  const week = buildWeek(open, memberId, weekStart, today, extra);
  const listed = new Set(week.rows.map((r) => r.taskId));
  const addable = open.filter((t) => t.kind !== "partner" && !listed.has(t.id));
  const dirty = Object.keys(typed).length > 0 || Object.keys(progress).length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Asks before throwing away what was typed.
  const leave = (action: () => void) => {
    if (dirty && !confirm("保存していない入力があります。破棄しますか？")) return;
    setTyped({});
    setProgress({});
    setErrors([]);
    setSaved(false);
    action();
  };

  const save = () => {
    // Only what differs from the saved value is sent.
    const edits: ActualEdit[] = week.rows.flatMap((row) =>
      row.cells.flatMap((cell) => {
        const value = typed[`${row.taskId}|${cell.date}`]?.trim();
        if (value === undefined) return [];
        const hours = value === "" ? null : Number(value.normalize("NFKC"));
        if (hours === (cell.actual ?? null)) return [];
        return [{ taskId: row.taskId, date: cell.date, hours }];
      })
    );
    const found = saveWeek({
      memberId,
      edits,
      progress: Object.entries(progress).map(([taskId, value]) => ({ taskId, value })),
      today,
    });
    setErrors(found);
    setSaved(found.length === 0);
    if (found.length === 0) {
      setTyped({});
      setProgress({});
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
        <h1 className="text-lg font-bold text-gray-900">週の実績入力</h1>
        <button type="button" onClick={() => leave(() => router.push("/"))} className="text-sm text-indigo-600 hover:underline">
          ← タイムラインに戻る
        </button>
      </header>
      <main className="space-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="メンバー" className={selectClass} value={memberId}
            onChange={(e) => leave(() => { setMemberId(e.target.value); setExtra([]); })}>
            {active.map((m) => <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={() => leave(() => setWeekStart((w) => shiftWeek(w, -1)))}>← 前の週</Button>
          <Button size="sm" variant="outline" onClick={() => leave(() => setWeekStart(weekStartOf(today)))}>今週</Button>
          <Button size="sm" variant="outline" onClick={() => leave(() => setWeekStart((w) => shiftWeek(w, 1)))}>次の週 →</Button>
          <span className="text-sm text-gray-600">{format(parseISO(weekStart), "yyyy年M月d日", { locale: ja })} の週</span>
          <select aria-label="表示する日" className={selectClass + " sm:hidden"} value={dayShown} onChange={(e) => setDayShown(Number(e.target.value))}>
            {week.days.map((d, i) => <option key={d} value={i}>{format(parseISO(d), "M/d(E)", { locale: ja })}</option>)}
          </select>
        </div>

        {week.rows.length === 0 ? (
          <p className="text-sm text-gray-500">この週に入力するタスクはありません</p>
        ) : (
          <WeekTable
            week={week}
            tasks={tasks}
            today={today}
            typed={typed}
            progress={progress}
            errors={errors}
            dayShown={dayShown}
            onType={(key, value) => { setTyped((t) => ({ ...t, [key]: value })); setSaved(false); }}
            onProgress={(taskId, value) => { setProgress((p) => ({ ...p, [taskId]: value })); setSaved(false); }}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {addable.length > 0 && (
            <select aria-label="タスクを追加" className={selectClass} value="" onChange={(e) => e.target.value && setExtra((x) => [...x, e.target.value])}>
              <option value="">＋ タスクを追加</option>
              {addable.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          )}
          <Button size="sm" variant="outline" onClick={() => setTyped((t) => fillFromPlan(week, t))}>空欄に予定と同じ時間を入れる</Button>
          <Button size="sm" onClick={save} disabled={!dirty}>保存</Button>
          {saved && <span role="status" className="text-sm text-emerald-600">保存しました</span>}
          {errors.length > 0 && <span role="alert" className="text-sm text-red-600">誤りがあるため、保存していません</span>}
        </div>
        <p className="text-xs text-gray-500">薄い数字は予定です。未来の日は入力できません。欄を空にして保存すると、記録を消します。</p>
      </main>
    </div>
  );
}
