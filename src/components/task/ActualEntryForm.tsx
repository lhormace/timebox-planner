import { useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { getMemberFullName } from "@/lib/member";
import { Task } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Records work on any day up to today, including days with nothing planned
// and members who aren't assigned yet.
export function ActualEntryForm({ task, today }: { task: Task; today: string }) {
  const { members, recordActual } = usePlannerStore();
  const candidates = members.filter((m) => !m.archivedAt);
  const [memberId, setMemberId] = useState(
    candidates.find((m) => task.memberIds?.includes(m.id))?.id ?? candidates[0]?.id ?? ""
  );
  const [date, setDate] = useState(today);
  const [hours, setHours] = useState("");
  const [error, setError] = useState("");

  if (candidates.length === 0) return null;
  const items = Object.fromEntries(candidates.map((m) => [m.id, getMemberFullName(m)]));

  const submit = () => {
    const existing = task.placements.find((p) => p.memberId === memberId && p.date === date);
    if (
      existing?.actualHours !== undefined &&
      !confirm(`この日の実績 ${existing.actualHours}h を ${hours}h に置き換えますか？`)
    ) {
      return;
    }
    const result = recordActual(task.id, memberId, date, Number(hours), today);
    if (result.ok) {
      setHours("");
      setError("");
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="space-y-2 border-t pt-3">
      <p className="text-xs font-medium text-gray-500">実績を追加</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label className="text-xs">担当者</Label>
          <Select items={items} value={memberId} onValueChange={(v) => v && setMemberId(v)}>
            <SelectTrigger aria-label="実績の担当者">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((m) => (
                <SelectItem key={m.id} value={m.id}>{getMemberFullName(m)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-32 flex-1 gap-1">
          <Label className="text-xs">日付</Label>
          <Input
            type="date"
            aria-label="実績の日付"
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="grid w-24 gap-1">
          <Label className="text-xs">時間</Label>
          <Input
            type="number"
            aria-label="実績の時間"
            min={0}
            max={24}
            step={0.25}
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </div>
        <Button size="sm" onClick={submit} disabled={!date || hours === ""}>
          記録
        </Button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
