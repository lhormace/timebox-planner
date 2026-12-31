import { usePlannerStore } from "@/store/usePlannerStore";
import { Project } from "@/types";
import { Card, EntryForm, Field } from "@/components/contracts/fields";

export function SalesForm({ project }: { project: Project }) {
  const { salesContracts, saveSalesContract, removeSalesContract } = usePlannerStore();
  const contract = salesContracts.find((c) => c.projectId === project.id);

  return (
    <Card title="受注（1プロジェクトに1件）">
      <EntryForm
        key={`${project.id}-${contract ? "edit" : "new"}`}
        keep
        submitLabel="受注を保存"
        onSubmit={(v) =>
          saveSalesContract({
            projectId: project.id,
            clientName: v.text("clientName"),
            amount: v.number("amount"),
            orderedOn: v.optional("orderedOn"),
            deliveryDue: v.text("deliveryDue"),
            acceptanceDue: v.optional("acceptanceDue"),
            acceptedOn: v.optional("acceptedOn"),
            paymentDue: v.optional("paymentDue"),
          })
        }
      >
        <Field label="顧客" name="clientName" defaultValue={contract?.clientName} />
        <Field label="請負金額（円）" name="amount" type="number" defaultValue={contract?.amount} />
        <Field label="受注日" name="orderedOn" type="date" defaultValue={contract?.orderedOn} />
        <Field label="納期" name="deliveryDue" type="date" defaultValue={contract?.deliveryDue} />
        <Field label="検収の予定" name="acceptanceDue" type="date" defaultValue={contract?.acceptanceDue} />
        <Field label="検収日" name="acceptedOn" type="date" defaultValue={contract?.acceptedOn} />
        <Field label="入金の予定" name="paymentDue" type="date" defaultValue={contract?.paymentDue} />
      </EntryForm>
      {contract && (
        <button
          type="button"
          className="text-xs text-gray-400 hover:text-red-500"
          onClick={() => {
            if (confirm("この受注の登録を削除しますか？")) removeSalesContract(project.id);
          }}
        >
          受注の登録を削除
        </button>
      )}
    </Card>
  );
}
