import { useState } from "react";
import { format, parseISO } from "date-fns";
import { usePlannerStore } from "@/store/usePlannerStore";
import { compareBaseline } from "@/lib/baseline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { diffColor, signed } from "@/components/task/VarianceSummary";

const day = (iso: string) => format(parseISO(iso), "yyyy/M/d");
const yen = (n: number) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}¥${Math.abs(Math.round(n)).toLocaleString("ja-JP")}`;

export function BaselinePanel({ projectId, today }: { projectId: string; today: string }) {
  const { tasks, members, settings, baselines, saveBaseline, removeBaseline } = usePlannerStore();
  const own = baselines.filter((b) => b.projectId === projectId);
  const [selectedId, setSelectedId] = useState("");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const selected = own.find((b) => b.id === selectedId) ?? own[0];
  const diff = selected ? compareBaseline(selected, tasks, members, settings, today) : undefined;
  const titleOf = (id: string) => tasks.find((t) => t.id === id)?.title ?? "";

  const save = () => {
    const result = saveBaseline({ projectId, name, reason, today });
    if (result.ok) {
      setName("");
      setReason("");
      setError("");
    } else {
      setError(result.message);
    }
  };

  const remove = () => {
    if (selected && confirm(`「${selected.name}」を削除しますか？ 元に戻せません。`)) {
      removeBaseline(selected.id);
    }
  };

  const item = (label: string, value: number | undefined, text: (n: number) => string) => (
    <div className="rounded bg-gray-50 px-2 py-1.5">
      <dt className="text-[10px] text-gray-500">{label}</dt>
      <dd className={`text-sm font-semibold ${value === undefined ? "" : diffColor(value)}`}>
        {value === undefined ? "−" : text(value)}
      </dd>
    </div>
  );

  return (
    <section className="space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-gray-500">計画の確定と比較</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="計画の名前"
          placeholder={own.length === 0 ? "当初計画" : `変更計画 ${own.length}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-7 w-36 text-xs"
        />
        {own.length > 0 && (
          <Input
            aria-label="変更の理由"
            placeholder="変更の理由（必須）"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="h-7 min-w-40 flex-1 text-xs"
          />
        )}
        <Button size="sm" variant="outline" onClick={save}>計画を確定</Button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}

      {selected && diff && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
            <select
              aria-label="比べる計画"
              value={selected.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded border border-input bg-background px-1 py-0.5"
            >
              {own.map((b) => (
                <option key={b.id} value={b.id}>{b.name}（{day(b.savedOn)}）</option>
              ))}
            </select>
            {selected.reason && <span>理由: {selected.reason}</span>}
            <Button variant="ghost" size="xs" onClick={remove}>削除</Button>
          </div>
          <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {item("見積の差", diff.estimatedDiff, (n) => `${signed(n)}h`)}
            {item("終了日の差（営業日）", diff.finishShiftDays, (n) => `${signed(n)}日`)}
            {item("完了見込みの差", diff.forecastDiff, (n) => `${signed(n)}h`)}
            {item("原価の差（見込み − 確定時）", diff.costDiff, yen)}
          </dl>
          {selected.costIncomplete && (
            <p className="text-[10px] text-amber-600">確定時に単価未設定の担当者を含みます（未計上）</p>
          )}
          <ul className="space-y-0.5 text-xs text-gray-600">
            {diff.tasks
              .filter((t) => t.estimatedDiff !== 0 || (t.finishShiftDays ?? 0) !== 0)
              .map((t) => (
                <li key={t.taskId}>
                  {titleOf(t.taskId)}：見積 {signed(t.estimatedDiff)}h
                  {t.finishShiftDays !== undefined && `、終了日 ${signed(t.finishShiftDays)}日`}
                </li>
              ))}
            {diff.added.map((id) => (
              <li key={id}>増えたタスク：{titleOf(id)}</li>
            ))}
            {diff.removed.map((t) => (
              <li key={t.taskId}>なくなったタスク：{t.title}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
