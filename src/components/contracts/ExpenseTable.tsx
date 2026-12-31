import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Expense, ExpenseCategory } from "@/types/contracts";
import { Card, EntryForm, Field, RemoveButton, SelectField, yen } from "@/components/contracts/fields";

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  license: "ライセンス",
  equipment: "機器",
  travel: "旅費",
  other: "その他",
};

export function ExpenseTable({ projectId }: { projectId: string }) {
  const { expenses, saveExpense, removeExpense } = usePlannerStore();
  const [editingId, setEditingId] = useState<string>();
  const own = expenses
    .filter((e) => e.projectId === projectId)
    .sort((a, b) => a.date.localeCompare(b.date));

  const form = (expense?: Expense) => (
    <EntryForm
      key={expense?.id ?? "new"}
      keep={!!expense}
      submitLabel={expense ? "費用を保存" : "費用を追加"}
      onSubmit={(v) =>
        saveExpense({
          id: expense?.id ?? uuidv4(),
          projectId,
          category: v.text("category") as ExpenseCategory,
          title: v.text("title"),
          amount: v.number("amount"),
          date: v.text("date"),
          confirmed: v.text("confirmed") === "yes",
        })
      }
    >
      <SelectField label="区分" name="category" defaultValue={expense?.category ?? "other"} options={Object.entries(CATEGORY_LABEL)} />
      <Field label="件名" name="title" defaultValue={expense?.title} />
      <Field label="金額（円）" name="amount" type="number" defaultValue={expense?.amount} />
      <Field label="日付" name="date" type="date" defaultValue={expense?.date} />
      <SelectField label="予定か確定か" name="confirmed" defaultValue={expense?.confirmed ? "yes" : "no"} options={[["no", "予定"], ["yes", "確定"]]} />
    </EntryForm>
  );

  return (
    <Card title="その他の費用">
      {own.length === 0 && <p className="text-xs text-gray-400">費用はありません</p>}
      {own.map((e) => (
        <div key={e.id} className="text-xs">
          <div className="flex items-center gap-2">
            <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => setEditingId(editingId === e.id ? undefined : e.id)}>
              {e.date} {e.title}
              <span className="ml-2 text-gray-500">
                {CATEGORY_LABEL[e.category]}・{e.amount === undefined ? "金額 未入力" : yen(e.amount)}・{e.confirmed ? "確定" : "予定"}
              </span>
            </button>
            <RemoveButton label={e.title} onClick={() => removeExpense(e.id)} />
          </div>
          {editingId === e.id && form(e)}
        </div>
      ))}
      {form()}
    </Card>
  );
}
