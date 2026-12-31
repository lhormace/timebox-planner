import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { isIsoDate } from "@/lib/dates";
import { MilestoneKind } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const selectClass = "h-8 rounded-lg border border-input bg-background px-2 text-xs";
export const MILESTONE_KIND_LABEL: Record<MilestoneKind, string> = {
  internal: "社内の節目",
  delivery: "納品",
  acceptance: "検収",
};

export function MilestoneEditor({ projectId, today }: { projectId: string; today: string }) {
  const { milestones, phases, addMilestone, updateMilestone, removeMilestone } = usePlannerStore();
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<MilestoneKind>("internal");
  const [phaseId, setPhaseId] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const own = milestones
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.date.localeCompare(b.date));
  const ownPhases = phases.filter((p) => p.projectId === projectId);

  const add = () => {
    addMilestone({
      id: uuidv4(),
      projectId,
      name: name.trim(),
      date,
      kind,
      ...(ownPhases.some((p) => p.id === phaseId) && { phaseId }),
      ...(dueOnly && { dueOnly }),
    });
    setName("");
    setDate("");
  };

  return (
    <section className="space-y-1.5 border-t pt-3">
      <p className="text-xs font-medium text-gray-600">マイルストーン</p>
      {own.map((m) => (
        <div key={m.id} className="flex flex-wrap items-center gap-2 rounded bg-gray-50 px-2 py-1 text-xs">
          <span className="min-w-0 flex-1 truncate">
            {format(parseISO(m.date), "M/d(E)", { locale: ja })} {m.name}
            <span className="ml-1 text-gray-400">
              {MILESTONE_KIND_LABEL[m.kind]}
              {m.phaseId && `・${ownPhases.find((p) => p.id === m.phaseId)?.name ?? ""}`}
            </span>
          </span>
          <label className="flex items-center gap-1" title="期限がこの日までのタスクだけを待つ">
            <input
              type="checkbox"
              checked={!!m.dueOnly}
              onChange={(e) => updateMilestone(m.id, { dueOnly: e.target.checked || undefined })}
            />
            期限内のみ
          </label>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={!!m.completedOn}
              onChange={(e) => updateMilestone(m.id, { completedOn: e.target.checked ? today : undefined })}
            />
            達成
          </label>
          <button
            type="button"
            aria-label={`マイルストーン ${m.name} を削除`}
            onClick={() => {
              if (confirm(`「${m.name}」を削除しますか？`)) removeMilestone(m.id);
            }}
            className="px-1 text-gray-400 hover:text-red-500"
          >
            ✕
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        <Input aria-label="マイルストーンの名前" placeholder="名前" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-32 text-xs" />
        <Input type="date" aria-label="マイルストーンの日付" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 w-36 text-xs" />
        <select aria-label="種類" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as MilestoneKind)}>
          {Object.entries(MILESTONE_KIND_LABEL).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select aria-label="対象の工程" className={selectClass} value={phaseId} onChange={(e) => setPhaseId(e.target.value)}>
          <option value="">プロジェクト全体</option>
          {ownPhases.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
          期限がこの日までのタスクだけを待つ
        </label>
        <Button size="sm" variant="outline" onClick={add} disabled={!name.trim() || !isIsoDate(date)}>追加</Button>
      </div>
    </section>
  );
}
