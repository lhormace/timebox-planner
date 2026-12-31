import { useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { validateProgress } from "@/lib/validation";
import { Task } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useChangeStatus, WorkStatusSelect } from "@/components/task/WorkStatusSelect";

export function ProgressControl({ task, today }: { task: Task; today: string }) {
  const { setProgress } = usePlannerStore();
  const changeStatus = useChangeStatus(today);
  const [error, setError] = useState("");
  const done = task.workStatus === "done";
  const value = done ? 100 : task.progressPct;

  const commit = (input: HTMLInputElement) => {
    const result = input.validity.badInput ? validateProgress("?") : validateProgress(input.value);
    if (result.ok) {
      setProgress(task.id, result.value);
      setError("");
    } else {
      input.value = String(task.progressPct ?? "");
      setError(result.message);
    }
  };

  const toggleDone = () => {
    const hasActual = task.placements.some((p) => p.actualHours !== undefined);
    changeStatus(task, done ? (hasActual ? "doing" : "todo") : "done");
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <WorkStatusSelect task={task} today={today} />
        <span className="text-xs text-gray-600">進捗率</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label="進捗率のスライダー"
          value={value ?? 0}
          disabled={done}
          onChange={(e) => setProgress(task.id, Number(e.target.value))}
          className="min-w-32 flex-1 accent-indigo-500"
        />
        <Input
          key={value ?? "unset"}
          type="number"
          min={0}
          max={100}
          placeholder="未入力"
          aria-label="進捗率"
          defaultValue={value ?? ""}
          disabled={done}
          onBlur={(e) => commit(e.currentTarget)}
          className="h-7 w-20 text-xs"
        />
        <span className="text-xs text-gray-500">%</span>
        <Button variant="outline" size="sm" onClick={toggleDone}>
          {done ? "未完了に戻す" : "完了にする"}
        </Button>
      </div>
      {!done && task.progressPct === 100 && (
        <p className="text-xs text-amber-600">進捗率が100%です。完了にしますか？</p>
      )}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
