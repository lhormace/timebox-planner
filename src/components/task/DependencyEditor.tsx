import { useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { MAX_LAG, MIN_LAG, getPredecessors, getSuccessors, isValidLag } from "@/lib/dependency";
import { Dependency, Task } from "@/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const selectClass = "h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs";

function Side({ task, side }: { task: Task; side: "predecessor" | "successor" }) {
  const { tasks, projects, dependencies, addDependency, updateDependencyLag, removeDependency } =
    usePlannerStore();
  const [search, setSearch] = useState("");
  const [otherId, setOtherId] = useState("");
  const [error, setError] = useState("");
  const label = side === "predecessor" ? "先行タスク" : "後続タスク";
  const links =
    side === "predecessor"
      ? getPredecessors(dependencies, task.id)
      : getSuccessors(dependencies, task.id);
  const otherOf = (d: Dependency) => (side === "predecessor" ? d.predecessorId : d.successorId);
  const linked = new Set(links.map(otherOf));
  const nameOf = (id: string) => {
    const t = tasks.find((x) => x.id === id);
    const project = projects.find((p) => p.id === t?.projectId);
    return `${project?.name ?? ""}－${t?.title ?? "不明"}`;
  };
  const candidates = tasks.filter(
    (t) =>
      t.id !== task.id &&
      !linked.has(t.id) &&
      nameOf(t.id).toLowerCase().includes(search.trim().toLowerCase())
  );
  const selected = candidates.some((t) => t.id === otherId) ? otherId : "";

  const add = () => {
    const result =
      side === "predecessor"
        ? addDependency(selected, task.id, 0)
        : addDependency(task.id, selected, 0);
    setError(result.ok ? "" : result.message);
    if (result.ok) {
      setOtherId("");
      setSearch("");
    }
  };

  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-gray-600">{label}</p>
      {links.map((d) => (
        <div key={otherOf(d)} className="flex items-center gap-2 rounded bg-gray-50 px-2 py-1 text-xs">
          <span className="min-w-0 flex-1 truncate">{nameOf(otherOf(d))}</span>
          <span className="text-gray-500">間隔</span>
          <Input
            key={d.lagDays}
            type="number"
            min={MIN_LAG}
            max={MAX_LAG}
            aria-label={`${nameOf(otherOf(d))}との間隔（営業日）`}
            defaultValue={d.lagDays}
            onBlur={(e) => {
              const lag = e.target.value === "" ? NaN : Number(e.target.value);
              if (isValidLag(lag)) updateDependencyLag(d.predecessorId, d.successorId, lag);
              else e.target.value = String(d.lagDays);
            }}
            className="h-6 w-16 px-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => removeDependency(d.predecessorId, d.successorId)}
            aria-label={`${nameOf(otherOf(d))}との関係を削除`}
            className="px-1 text-gray-400 hover:text-red-500"
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex gap-1.5">
        <Input
          aria-label={`${label}を検索`}
          placeholder="検索"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-8 w-24 text-xs"
        />
        <select
          aria-label={`追加する${label}`}
          className={selectClass}
          value={selected}
          onChange={(e) => setOtherId(e.target.value)}
        >
          <option value="">選んでください（{candidates.length}件）</option>
          {candidates.map((t) => (
            <option key={t.id} value={t.id}>{nameOf(t.id)}</option>
          ))}
        </select>
        <Button type="button" size="sm" variant="outline" onClick={add} disabled={!selected}>
          追加
        </Button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

// Changes are saved as they are made, not with the rest of the dialog.
export function DependencyEditor({ task }: { task: Task }) {
  return (
    <div className="space-y-2 border-t pt-3">
      <Side task={task} side="predecessor" />
      <Side task={task} side="successor" />
      <p className="text-[10px] text-gray-400">
        前後関係は追加・削除するとすぐに保存されます。間隔は営業日で、−1は同じ日から始められます。
      </p>
    </div>
  );
}
