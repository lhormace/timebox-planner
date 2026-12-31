import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { toIsoDate } from "@/lib/dates";
import { planReschedule } from "@/lib/reschedule";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const day = (iso?: string) => (iso ? format(parseISO(iso), "M/d(E)", { locale: ja }) : "なし");

export function RescheduleDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const store = usePlannerStore();
  const today = toIsoDate(new Date());
  const [from, setFrom] = useState(today);
  const [maxPerDay, setMaxPerDay] = useState("8");
  const input = { projectId, from, maxPerDay: Number(maxPerDay), today };
  const result = planReschedule({ ...store, ...input });
  const plan = result.ok ? result.value : undefined;

  const apply = () => {
    if (store.reschedule(input).ok) onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>予定を組み直す</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-gray-500">
          開始日以降の実績のない予定をいったん外し、残りの時間を担当者の空いている時間に置き直します。先行が終わったあとに、期限の早いタスクから置きます。実績は変わりません。
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs text-gray-500">
            開始日
            <Input type="date" value={from} min={today} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs text-gray-500">
            1タスクの1日の上限（h）
            <Input type="number" min={0.5} max={24} step={0.5} value={maxPerDay} onChange={(e) => setMaxPerDay(e.target.value)} />
          </label>
        </div>

        {!result.ok && <p role="alert" className="text-sm text-red-600">{result.message}</p>}
        {plan && plan.changes.length === 0 && <p className="text-sm text-gray-500">変わる予定はありません</p>}
        {plan && plan.changes.length > 0 && (
          <div className="max-h-64 overflow-auto rounded border border-gray-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  {["タスク", "今の最終日", "組み直し後", "期限"].map((h) => (
                    <th key={h} className="px-2 py-1 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {plan.changes.map((c) => (
                  <tr key={c.taskId} className="border-t border-gray-100">
                    <td className="px-2 py-1">{c.title}</td>
                    <td className="px-2 py-1">{day(c.before)}</td>
                    <td className={"px-2 py-1 " + (c.late ? "font-semibold text-red-600" : "")}>
                      {day(c.after)}
                      {c.late && " ⚠"}
                      {c.unplaced > 0 && ` 置けない ${c.unplaced}h`}
                    </td>
                    <td className="px-2 py-1">{day(c.deadline)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {plan && plan.skipped.length > 0 && (
          <p className="text-xs text-amber-600">
            対象外: {plan.skipped.map((s) => `${s.title}（${s.reason}）`).join("、")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>キャンセル</Button>
          <Button size="sm" onClick={apply} disabled={!plan || plan.tasks.length === 0}>組み直す</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
