import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { ACCEPTANCE_LABEL, getAcceptanceDays, getAcceptanceState, roundsOf } from "@/lib/acceptance";
import {
  findContractWarnings,
  getHoursConsumedPct,
  getOrderDue,
  getOrderProgress,
  hoursLabel,
} from "@/lib/contracts";
import { Result } from "@/lib/result";
import { OrderKind, OrderStatus, PurchaseOrder } from "@/types/contracts";
import { Button } from "@/components/ui/button";
import { Card, EntryForm, Field, RemoveButton, SelectField, yen } from "@/components/contracts/fields";
import { DeliverableDetail } from "@/components/contracts/DeliverableDetail";

const KIND_LABEL: Record<OrderKind, string> = { fixed: "請負", quasi_mandate: "準委任" };
const STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "下書き",
  ordered: "発注済み",
  closed: "完了",
  cancelled: "中止",
};

function OrderForm({ projectId, order }: { projectId: string; order?: PurchaseOrder }) {
  const { partners, addPartner, saveOrder } = usePlannerStore();
  const fixed = !!order && order.status !== "draft";

  return (
    <EntryForm
      keep={!!order}
      submitLabel={order ? "発注の内容を保存" : "下書きとして追加"}
      onSubmit={(v): Result<unknown> => {
        const partner = fixed
          ? ({ ok: true, value: order.partnerId } as const)
          : addPartner(v.text("partner"));
        if (!partner.ok) return partner;
        return saveOrder({
          ...order,
          id: order?.id ?? uuidv4(),
          projectId,
          partnerId: partner.value,
          title: v.text("title"),
          scope: v.optional("scope"),
          kind: fixed ? order.kind : (v.text("kind") as OrderKind),
          status: order?.status ?? "draft",
          amount: fixed ? order.amount : v.number("amount"),
          orderedOn: v.optional("orderedOn"),
          termsNotifiedOn: v.optional("termsNotifiedOn"),
          startDate: v.text("startDate"),
          dueDate: fixed ? order.dueDate : v.text("dueDate"),
          plannedHours: v.number("plannedHours"),
        });
      }}
    >
      <label className="grid gap-0.5 text-[11px] text-gray-500">
        協力会社（会社名）
        <input
          name="partner"
          list="partner-names"
          maxLength={100}
          disabled={fixed}
          defaultValue={partners.find((p) => p.id === order?.partnerId)?.name ?? ""}
          className="h-8 rounded-lg border border-input bg-background px-2 text-xs disabled:bg-gray-100"
        />
        <datalist id="partner-names">
          {partners.map((p) => <option key={p.id} value={p.name} />)}
        </datalist>
      </label>
      <Field label="件名" name="title" defaultValue={order?.title} />
      <SelectField label="契約の種類" name="kind" defaultValue={order?.kind ?? "fixed"} disabled={fixed} options={Object.entries(KIND_LABEL)} />
      <Field label="発注額（円）" name="amount" type="number" defaultValue={order?.amount} disabled={fixed} />
      <Field label="開始日" name="startDate" type="date" defaultValue={order?.startDate} />
      <Field label="納期" name="dueDate" type="date" defaultValue={order?.dueDate} disabled={fixed} />
      <Field label="予定の合計時間（準委任）" name="plannedHours" type="number" defaultValue={order?.plannedHours} />
      <Field label="発注日" name="orderedOn" type="date" defaultValue={order?.orderedOn} />
      <Field label="条件を明示した日" name="termsNotifiedOn" type="date" defaultValue={order?.termsNotifiedOn} />
      <Field label="範囲" name="scope" defaultValue={order?.scope} />
    </EntryForm>
  );
}

function StatusActions({ order }: { order: PurchaseOrder }) {
  const { deliverables, setOrderStatus, removeOrder } = usePlannerStore();
  const [settled, setSettled] = useState("");
  const [error, setError] = useState("");
  const run = (result: Result<void>) => setError(result.ok ? "" : result.message);
  const noDeliverables = !deliverables.some((d) => d.purchaseOrderId === order.id);

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {order.status === "draft" && (
        <>
          <Button size="sm" onClick={() => run(setOrderStatus(order.id, "ordered"))}>発注済みにする</Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (confirm(`下書き「${order.title}」と、その成果物を削除しますか？`)) run(removeOrder(order.id));
            }}
          >
            下書きを削除
          </Button>
        </>
      )}
      {order.status === "ordered" && (
        <>
          <Button
            size="sm"
            onClick={() => {
              if (order.kind === "quasi_mandate" && noDeliverables && !confirm("成果物がありません。この発注を完了にしますか？")) return;
              run(setOrderStatus(order.id, "closed"));
            }}
          >
            完了にする
          </Button>
          <input
            type="number"
            aria-label="精算額（円）"
            placeholder="精算額（円）"
            value={settled}
            onChange={(e) => setSettled(e.target.value)}
            className="h-8 w-32 rounded-lg border border-input px-2"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              if (!confirm(`「${order.title}」を中止にしますか？ 元に戻せません。`)) return;
              run(setOrderStatus(order.id, "cancelled", { settledAmount: settled === "" ? undefined : Number(settled) }));
            }}
          >
            中止にする
          </Button>
        </>
      )}
      {error && <span role="alert" className="text-red-600">{error}</span>}
    </div>
  );
}

function MonthlyReports({ order }: { order: PurchaseOrder }) {
  const { monthlyReports, saveReport, removeReport } = usePlannerStore();
  const own = monthlyReports
    .filter((r) => r.purchaseOrderId === order.id)
    .sort((a, b) => a.month.localeCompare(b.month));
  const pct = getHoursConsumedPct(order, monthlyReports);

  return (
    <div className="space-y-1.5 border-t pt-2">
      <p className="text-xs font-medium text-gray-600">
        月ごとの作業報告（会社の合計）
        {pct !== undefined && (
          <span className={`ml-2 ${pct >= 80 ? "text-red-600" : "text-gray-500"}`}>
            時間の消化率 {pct.toFixed(1)}% {hoursLabel(pct)}
          </span>
        )}
      </p>
      {own.map((r) => (
        <p key={r.id} className="flex items-center gap-2 text-xs">
          <span>{r.month.slice(0, 7)}</span>
          <span>{r.hours}h</span>
          <span>{r.amount === undefined ? "確定額 未入力" : yen(r.amount)}</span>
          <RemoveButton label={`${r.month.slice(0, 7)}の報告`} onClick={() => removeReport(r.id)} />
        </p>
      ))}
      <EntryForm
        submitLabel="報告を追加"
        onSubmit={(v) =>
          saveReport({
            id: uuidv4(),
            purchaseOrderId: order.id,
            month: v.text("month") ? `${v.text("month")}-01` : "",
            hours: v.number("hours") ?? NaN,
            amount: v.number("amount"),
          })
        }
      >
        <Field label="対象の月" name="month" type="month" />
        <Field label="合計時間" name="hours" type="number" />
        <Field label="確定額（円）" name="amount" type="number" />
      </EntryForm>
    </div>
  );
}

function Deliverables({ order, today }: { order: PurchaseOrder; today: string }) {
  const { deliverables, submissions, tasks, addDeliverable } = usePlannerStore();
  const [openId, setOpenId] = useState<string>();
  const own = deliverables.filter((d) => d.purchaseOrderId === order.id);
  const open = order.status === "draft" || order.status === "ordered";

  return (
    <div className="space-y-1.5 border-t pt-2">
      <p className="text-xs font-medium text-gray-600">成果物</p>
      {own.map((d) => {
        const title = tasks.find((t) => t.id === d.taskId)?.title ?? "不明";
        const state = getAcceptanceState(d, submissions);
        return (
          <div key={d.id} className="rounded border border-gray-200">
            <button
              type="button"
              aria-expanded={openId === d.id}
              onClick={() => setOpenId(openId === d.id ? undefined : d.id)}
              className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs hover:bg-gray-50"
            >
              <span className="min-w-0 truncate">{openId === d.id ? "▾" : "▸"} {title}</span>
              <span className="shrink-0 text-gray-500">
                {ACCEPTANCE_LABEL[state]}・{roundsOf(submissions, d.id).length}回納品
              </span>
            </button>
            {openId === d.id && <DeliverableDetail deliverable={d} today={today} />}
          </div>
        );
      })}
      {open && (
        <EntryForm
          submitLabel="成果物を追加"
          onSubmit={(v) => addDeliverable(order.id, v.text("title"), v.number("weight") ?? 1)}
        >
          <Field label="成果物の名前" name="title" />
          <Field label="重み（進捗の平均に使う）" name="weight" type="number" defaultValue={1} />
        </EntryForm>
      )}
    </div>
  );
}

export function OrderList({ projectId, today }: { projectId: string; today: string }) {
  const data = usePlannerStore();
  const [openId, setOpenId] = useState<string>();
  const orders = data.purchaseOrders.filter((o) => o.projectId === projectId);
  const warnings = findContractWarnings(data, projectId);

  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const due = getOrderDue(order, data.changeOrders);
        const progress = getOrderProgress(order.id, data.deliverables, data.tasks);
        const late = data.deliverables
          .filter((d) => d.purchaseOrderId === order.id)
          .map((d) => getAcceptanceDays(due, roundsOf(data.submissions, d.id), data.settings, today).lateDays ?? 0)
          .reduce((a, b) => Math.max(a, b), 0);
        const partner = data.partners.find((p) => p.id === order.partnerId)?.name ?? "不明";
        const reversed = warnings.some((w) => w.kind === "due" && w.message.includes(order.title));
        return (
          <Card key={order.id}>
            <button
              type="button"
              aria-expanded={openId === order.id}
              onClick={() => setOpenId(openId === order.id ? undefined : order.id)}
              className="w-full text-left"
            >
              <span className="text-sm font-semibold text-gray-800">
                {openId === order.id ? "▾" : "▸"} {order.title}
              </span>
              <span className="ml-2 text-xs text-gray-500">
                {partner}・{KIND_LABEL[order.kind]}・{STATUS_LABEL[order.status]}・進捗{" "}
                {progress === undefined ? "未入力" : `${Math.round(progress)}%`}・納期 {due}
                {order.amount !== undefined && `・${yen(order.amount)}`}
              </span>
              {late > 0 && <span className="ml-2 text-xs text-red-600">納品の遅れ {late}日</span>}
              {reversed && <span className="ml-2 text-xs text-red-600">⚠ 納期の逆転</span>}
            </button>
            {openId === order.id && (
              <div className="space-y-2">
                <OrderForm key={order.status} projectId={projectId} order={order} />
                <StatusActions order={order} />
                {order.kind === "quasi_mandate" && <MonthlyReports order={order} />}
                <Deliverables order={order} today={today} />
              </div>
            )}
          </Card>
        );
      })}
      <Card title="発注を追加">
        <p className="text-[11px] text-gray-500">協力会社は会社名だけを登録します。担当者の氏名は入力しないでください。</p>
        <OrderForm projectId={projectId} />
      </Card>
    </div>
  );
}
