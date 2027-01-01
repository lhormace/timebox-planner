import { useState } from "react";
import Link from "next/link";
import { useServerStatus } from "@/store/serverSync";
import { usePlannerStore } from "@/store/usePlannerStore";
import { toIsoDate } from "@/lib/dates";
import { Button } from "@/components/ui/button";
import { ChangeTable } from "@/components/contracts/ChangeTable";
import { DefectTable } from "@/components/contracts/DefectTable";
import { ExpenseTable } from "@/components/contracts/ExpenseTable";
import { Card } from "@/components/contracts/fields";
import { OrderList } from "@/components/contracts/OrderList";
import { ProfitPanel } from "@/components/contracts/ProfitPanel";
import { SalesForm } from "@/components/contracts/SalesForm";

const TABS = ["採算", "受注", "発注と成果物", "不具合", "変更", "その他の費用"] as const;

export function ContractsView() {
  const signedIn = useServerStatus((st) => st.accountName !== undefined);
  const { projects, purchaseOrders, deliverables } = usePlannerStore();
  const [projectId, setProjectId] = useState((projects.find((p) => !p.closedOn) ?? projects[0])?.id ?? "");
  const [tab, setTab] = useState<(typeof TABS)[number]>("採算");
  const today = toIsoDate(new Date());
  const project = projects.find((p) => p.id === projectId) ?? projects[0];
  const orderIds = new Set(purchaseOrders.filter((o) => o.projectId === project?.id).map((o) => o.id));

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
        <h1 className="text-lg font-bold text-gray-900">発注と受入</h1>
        <Link href="/" className="text-sm text-indigo-600 hover:underline">← タイムラインに戻る</Link>
      </header>
      <main className="mx-auto max-w-4xl space-y-3 px-4 py-4">
        {!signedIn && (
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            金額はこのブラウザに暗号化されずに保存されます。実際の金額は入れず、架空の金額で試してください。
          </p>
        )}
        {!project ? (
          <p className="text-sm text-gray-400">先にプロジェクトを登録してください</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="プロジェクト"
                value={project.id}
                onChange={(e) => setProjectId(e.target.value)}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
              >
                {projects.map((p) => <option key={p.id} value={p.id}>{p.name}{p.closedOn && "（終了）"}</option>)}
              </select>
              {TABS.map((t) => (
                <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {t}
                </Button>
              ))}
            </div>
            {/* The key resets open rows and half-typed entries per project. */}
            <div key={project.id} className="space-y-3">
              {tab === "採算" && <ProfitPanel project={project} today={today} />}
              {tab === "受注" && <SalesForm project={project} />}
              {tab === "発注と成果物" && <OrderList projectId={project.id} today={today} />}
              {tab === "不具合" && (
                <Card title="不具合（追加は、成果物の画面から）">
                  <DefectTable today={today} deliverableIds={deliverables.filter((d) => orderIds.has(d.purchaseOrderId)).map((d) => d.id)} />
                </Card>
              )}
              {tab === "変更" && <ChangeTable projectId={project.id} />}
              {tab === "その他の費用" && <ExpenseTable projectId={project.id} />}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
