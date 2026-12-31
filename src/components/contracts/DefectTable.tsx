import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { roundsOf } from "@/lib/acceptance";
import { getMemberFullName } from "@/lib/member";
import { Defect, DefectCause, DefectSeverity, DefectStatus } from "@/types/contracts";
import { EntryForm, Field, RemoveButton, SelectField } from "@/components/contracts/fields";

export const SEVERITY_LABEL: Record<DefectSeverity, string> = { critical: "重大", major: "中", minor: "軽微" };
export const CAUSE_LABEL: Record<DefectCause, string> = {
  undecided: "未判定",
  partner: "協力会社",
  own: "当社",
  spec_change: "仕様変更",
};
export const DEFECT_STATUS_LABEL: Record<DefectStatus, string> = {
  open: "対応中",
  fixed: "修正済み",
  verified: "確認済み",
  wont_fix: "対応しない",
};

export function DefectTable({
  deliverableIds,
  today,
  canAdd,
}: {
  deliverableIds: string[];
  today: string;
  canAdd?: boolean;
}) {
  const data = usePlannerStore();
  const { defects, members, deliverables, tasks, submissions, testCases, saveDefect, removeDefect } = data;
  const [editingId, setEditingId] = useState<string>();
  const own = defects.filter((d) => deliverableIds.includes(d.deliverableId));
  const nameOf = (id: string) =>
    tasks.find((t) => t.id === deliverables.find((d) => d.id === id)?.taskId)?.title ?? "不明";
  const single = deliverableIds.length === 1 ? deliverableIds[0] : undefined;

  const form = (defect?: Defect) => (
    <EntryForm
      key={defect?.id ?? "new"}
      keep={!!defect}
      submitLabel={defect ? "不具合を保存" : "不具合を追加"}
      onSubmit={(v) => {
        const deliverableId = defect?.deliverableId ?? single!;
        const latest = roundsOf(submissions, deliverableId).at(-1);
        if (!defect && !latest) return { ok: false, message: "納品を登録してから追加してください" };
        return saveDefect({
          ...defect,
          id: defect?.id ?? uuidv4(),
          deliverableId,
          submissionId: defect?.submissionId ?? latest!.id,
          createdOn: defect?.createdOn ?? today,
          title: v.text("title"),
          description: v.optional("description"),
          severity: v.text("severity") as DefectSeverity,
          cause: v.text("cause") as DefectCause,
          status: v.text("status") as DefectStatus,
          ownerId: v.optional("ownerId"),
          dueOn: v.optional("dueOn"),
          testCaseId: v.optional("testCaseId"),
        });
      }}
    >
      <Field label="件名" name="title" defaultValue={defect?.title} />
      <SelectField label="重さ" name="severity" defaultValue={defect?.severity ?? "major"} options={Object.entries(SEVERITY_LABEL)} />
      <SelectField label="原因" name="cause" defaultValue={defect?.cause ?? "undecided"} options={Object.entries(CAUSE_LABEL)} />
      <SelectField label="状態" name="status" defaultValue={defect?.status ?? "open"} options={Object.entries(DEFECT_STATUS_LABEL)} />
      <SelectField
        label="対応する人"
        name="ownerId"
        defaultValue={defect?.ownerId ?? ""}
        options={[["", "未定"], ...members.filter((m) => !m.archivedAt || m.id === defect?.ownerId).map((m): [string, string] => [m.id, getMemberFullName(m)])]}
      />
      <Field label="期限" name="dueOn" type="date" defaultValue={defect?.dueOn} />
      <SelectField
        label="もとの試験の項目"
        name="testCaseId"
        defaultValue={defect?.testCaseId ?? ""}
        options={[["", "なし"], ...testCases.filter((c) => c.deliverableId === (defect?.deliverableId ?? single)).map((c): [string, string] => [c.id, c.title])]}
      />
      <Field label="説明（対応しない場合は理由）" name="description" defaultValue={defect?.description} />
    </EntryForm>
  );

  return (
    <div className="space-y-1.5">
      {own.length === 0 && <p className="text-xs text-gray-400">不具合はありません</p>}
      {own.map((d) => (
        <div key={d.id} className="text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => setEditingId(editingId === d.id ? undefined : d.id)}>
              <span className={d.severity === "critical" ? "font-semibold text-red-600" : "text-gray-500"}>
                [{SEVERITY_LABEL[d.severity]}]
              </span>{" "}
              {d.title}
              <span className="ml-2 text-gray-500">
                {!single && `${nameOf(d.deliverableId)}・`}
                {DEFECT_STATUS_LABEL[d.status]}・原因 {CAUSE_LABEL[d.cause]}
                {d.dueOn && `・期限 ${d.dueOn}`}
              </span>
            </button>
            <RemoveButton label={d.title} onClick={() => removeDefect(d.id)} />
          </div>
          {editingId === d.id && form(d)}
        </div>
      ))}
      {single && canAdd && form()}
      {single && !canAdd && <p className="text-xs text-gray-400">不具合は、納品を登録したあとに追加できます</p>}
    </div>
  );
}
