import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-xs";

export function PhaseEditor({ projectId }: { projectId: string }) {
  const { phases, addPhase, updatePhase, removePhase } = usePlannerStore();
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [error, setError] = useState("");
  const own = phases
    .filter((p) => p.projectId === projectId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const top = own.filter((p) => !p.parentId);
  const ordered = top.flatMap((p) => [p, ...own.filter((c) => c.parentId === p.id)]);

  const add = () => {
    const result = addPhase({
      id: uuidv4(),
      projectId,
      name: name.trim(),
      sortOrder: own.reduce((max, p) => Math.max(max, p.sortOrder), 0) + 1,
      ...(top.some((p) => p.id === parentId) && { parentId }),
    });
    setError(result.ok ? "" : result.message);
    if (result.ok) setName("");
  };

  return (
    <section className="space-y-1.5">
      <p className="text-xs font-medium text-gray-600">工程（2階層まで）</p>
      {ordered.map((p) => (
        <div key={p.id} className="flex items-center gap-2" style={{ paddingLeft: p.parentId ? 16 : 0 }}>
          <Input
            aria-label={`工程 ${p.name} の名前`}
            defaultValue={p.name}
            onBlur={(e) => {
              const value = e.target.value.trim();
              if (value) updatePhase(p.id, { name: value });
              else e.target.value = p.name;
            }}
            className="h-7 text-xs"
          />
          <button
            type="button"
            aria-label={`工程 ${p.name} を削除`}
            onClick={() => {
              if (confirm(`工程「${p.name}」を削除しますか？ 中のタスクは1つ上に移ります。`)) removePhase(p.id);
            }}
            className="px-1 text-xs text-gray-400 hover:text-red-500"
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        <Input aria-label="新しい工程の名前" placeholder="工程の名前" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-40 text-xs" />
        <select aria-label="上の工程" className={selectClass} value={parentId} onChange={(e) => setParentId(e.target.value)}>
          <option value="">最上位</option>
          {top.map((p) => (
            <option key={p.id} value={p.id}>{p.name} の下</option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={add} disabled={!name.trim()}>工程を追加</Button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </section>
  );
}
