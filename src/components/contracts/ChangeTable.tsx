import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { findContractWarnings } from "@/lib/contracts";
import { ChangeOrder, ChangeStatus } from "@/types/contracts";
import { Card, EntryForm, Field, RemoveButton, SelectField, yen } from "@/components/contracts/fields";

export const CHANGE_STATUS_LABEL: Record<ChangeStatus, string> = {
  proposed: "起案",
  negotiating: "協議中",
  agreed: "合意",
  rejected: "却下",
};

export function ChangeTable({ projectId }: { projectId: string }) {
  const data = usePlannerStore();
  const { changeOrders, purchaseOrders, saveChange, removeChange } = data;
  const [editingId, setEditingId] = useState<string>();
  const [side, setSide] = useState<ChangeOrder["side"]>("client");
  const [error, setError] = useState("");
  const own = changeOrders.filter((c) => c.projectId === projectId);
  const orders = purchaseOrders.filter((o) => o.projectId === projectId);
  const clientChanges = own.filter((c) => c.side === "client");

  const form = (change?: ChangeOrder) => {
    const target = change?.side ?? side;
    return (
      <EntryForm
        key={change?.id ?? "new"}
        keep={!!change}
        submitLabel={change ? "変更を保存" : "変更を追加"}
        onSubmit={(v) =>
          saveChange({
            id: change?.id ?? uuidv4(),
            projectId,
            side: target,
            purchaseOrderId: target === "partner" ? v.optional("purchaseOrderId") : undefined,
            clientChangeId: target === "partner" ? v.optional("clientChangeId") : undefined,
            title: v.text("title"),
            reason: v.optional("reason"),
            amountDelta: v.number("amountDelta"),
            newDueDate: v.optional("newDueDate"),
            status: v.text("status") as ChangeStatus,
            agreedOn: v.optional("agreedOn"),
          })
        }
      >
        <SelectField
          label="相手"
          name="side"
          defaultValue={target}
          disabled={!!change}
          onChange={(value) => setSide(value as ChangeOrder["side"])}
          options={[["client", "顧客"], ["partner", "協力会社"]]}
        />
        {target === "partner" && (
          <>
            <SelectField label="発注" name="purchaseOrderId" defaultValue={change?.purchaseOrderId ?? ""} options={[["", "選んでください"], ...orders.map((o): [string, string] => [o.id, o.title])]} />
            <SelectField label="もとの顧客との変更" name="clientChangeId" defaultValue={change?.clientChangeId ?? ""} options={[["", "なし"], ...clientChanges.map((c): [string, string] => [c.id, c.title])]} />
          </>
        )}
        <Field label="件名" name="title" defaultValue={change?.title} />
        <Field label="理由" name="reason" defaultValue={change?.reason} />
        <Field label="金額の増減（円）" name="amountDelta" type="number" defaultValue={change?.amountDelta} />
        <Field label="新しい納期" name="newDueDate" type="date" defaultValue={change?.newDueDate} />
        <SelectField label="状態" name="status" defaultValue={change?.status ?? "proposed"} options={Object.entries(CHANGE_STATUS_LABEL)} />
        <Field label="合意日" name="agreedOn" type="date" defaultValue={change?.agreedOn} />
      </EntryForm>
    );
  };

  return (
    <Card title="契約の変更">
      {findContractWarnings(data, projectId).map((w) => (
        <p key={w.message} className="text-xs text-red-600">⚠ {w.message}</p>
      ))}
      {own.length === 0 && <p className="text-xs text-gray-400">変更はありません</p>}
      {own.map((c) => (
        <div key={c.id} className="text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={c.status === "agreed"}
              className="min-w-0 flex-1 text-left enabled:hover:underline"
              onClick={() => setEditingId(editingId === c.id ? undefined : c.id)}
            >
              {c.side === "client" ? "顧客" : `協力会社（${orders.find((o) => o.id === c.purchaseOrderId)?.title ?? "不明"}）`}：{c.title}
              <span className="ml-2 text-gray-500">
                {CHANGE_STATUS_LABEL[c.status]}
                {c.amountDelta !== undefined && `・${c.amountDelta >= 0 ? "+" : ""}${yen(c.amountDelta)}`}
                {c.newDueDate && `・新納期 ${c.newDueDate}`}
                {c.agreedOn && `・合意日 ${c.agreedOn}`}
              </span>
            </button>
            {c.status !== "agreed" && (
              <RemoveButton
                label={c.title}
                onClick={() => {
                  const result = removeChange(c.id);
                  setError(result.ok ? "" : result.message);
                }}
              />
            )}
          </div>
          {editingId === c.id && c.status !== "agreed" && form(c)}
        </div>
      ))}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <p className="text-[11px] text-gray-500">合意した変更は書き換えられません。直すときは、打ち消す変更を登録してください。</p>
      {form()}
    </Card>
  );
}
