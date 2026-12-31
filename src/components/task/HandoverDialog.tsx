import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { planHandover } from "@/lib/handover";
import { getMemberFullName } from "@/lib/member";
import { Task } from "@/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const day = (iso: string) => format(parseISO(iso), "M月d日(E)", { locale: ja });
const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-sm";

export function HandoverDialog({
  task,
  today,
  onClose,
}: {
  task: Task;
  today: string;
  onClose: () => void;
}) {
  const { tasks, members, settings, handOver } = usePlannerStore();
  const sources = members.filter((m) => task.memberIds?.includes(m.id));
  const [fromId, setFromId] = useState(sources[0]?.id ?? "");
  const [toId, setToId] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [splitPartial, setSplitPartial] = useState(true);
  const targets = members.filter((m) => !m.archivedAt && m.id !== fromId);
  const input = { taskId: task.id, fromId, toId, startDate, splitPartial };
  const plan = toId ? planHandover(tasks, members, input, settings) : undefined;
  const remaining = task.placements.filter(
    (p) => p.memberId === fromId && p.actualHours !== undefined
  );

  const run = () => {
    if (handOver(input).ok) onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>担当を引き継ぐ</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1">
            <span className="text-xs text-gray-500">元の担当者</span>
            <select
              className={selectClass}
              value={fromId}
              onChange={(e) => {
                setFromId(e.target.value);
                setToId("");
              }}
            >
              {sources.map((m) => (
                <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-gray-500">新しい担当者</span>
            <select className={selectClass} value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">選んでください</option>
              {targets.map((m) => (
                <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-gray-500">引き継ぐ日</span>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>

          {plan && !plan.ok && <p className="text-xs text-red-500">{plan.message}</p>}
          {plan?.ok && (
            <>
              {plan.value.partialCount > 0 && (
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={splitPartial}
                    onChange={(e) => setSplitPartial(e.target.checked)}
                  />
                  途中の日の残りも移す
                </label>
              )}
              <div className="space-y-1 rounded bg-gray-50 p-2 text-xs">
                <p className="font-medium">移る予定（{plan.value.moved.length}日）</p>
                {plan.value.moved.length === 0 && <p>なし（担当者だけを変更します）</p>}
                {plan.value.moved.map((m) => (
                  <p key={m.date}>{day(m.date)}　{m.hours}h</p>
                ))}
                <p className="pt-1 font-medium">
                  元の担当者に残る実績　
                  {remaining.reduce((s, p) => s + (p.actualHours ?? 0), 0)}h
                </p>
              </div>
              {plan.value.unrecordedBefore > 0 && (
                <p className="text-xs text-amber-600">
                  引き継ぐ日より前に、実績が未入力の日が{plan.value.unrecordedBefore}日あります
                </p>
              )}
              {plan.value.overloaded.map((d) => (
                <p key={d.date} className="text-xs text-red-600">
                  {day(d.date)} は新しい担当者の予定が{d.hours}hになります
                </p>
              ))}
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>キャンセル</Button>
            <Button size="sm" onClick={run} disabled={!plan?.ok}>引き継ぐ</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
