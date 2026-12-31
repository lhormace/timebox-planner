import { FormEvent, ReactNode, useState } from "react";
import { Result } from "@/lib/result";
import { Button } from "@/components/ui/button";

export const inputClass =
  "h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-xs disabled:bg-gray-100 disabled:text-gray-500";

export const yen = (n: number) => `${n.toLocaleString("ja-JP")}円`;

export function Field({
  label,
  name,
  type = "text",
  defaultValue,
  disabled,
}: {
  label: string;
  name: string;
  type?: "text" | "date" | "month" | "number";
  defaultValue?: string | number;
  disabled?: boolean;
}) {
  return (
    <label className="grid min-w-0 gap-0.5 text-[11px] text-gray-500">
      {label}
      <input
        className={inputClass}
        name={name}
        type={type}
        step={type === "number" ? "any" : undefined}
        maxLength={type === "text" ? 500 : undefined}
        defaultValue={defaultValue ?? ""}
        disabled={disabled}
      />
    </label>
  );
}

export function SelectField({
  label,
  name,
  options,
  defaultValue,
  disabled,
  onChange,
}: {
  label: string;
  name: string;
  options: [string, string][];
  defaultValue?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-0.5 text-[11px] text-gray-500">
      {label}
      <select
        className={inputClass}
        name={name}
        defaultValue={defaultValue}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  );
}

export type Values = {
  text: (name: string) => string;
  optional: (name: string) => string | undefined;
  number: (name: string) => number | undefined;
};

// A form that reads its fields on submit and shows why it was refused. Fields
// that are disabled return nothing, so callers fall back to the saved value.
export function EntryForm({
  submitLabel,
  onSubmit,
  keep,
  children,
}: {
  submitLabel: string;
  onSubmit: (values: Values) => Result<unknown>;
  keep?: boolean; // keep the entries after saving (edit forms)
  children: ReactNode;
}) {
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const result = onSubmit({
      text,
      optional: (name) => text(name) || undefined,
      number: (name) => (text(name) === "" ? undefined : Number(text(name))),
    });
    setError(result.ok ? "" : result.message);
    setSaved(result.ok && !!keep);
    if (result.ok && !keep) form.reset();
  };

  return (
    <form onSubmit={submit} onChange={() => setSaved(false)} className="space-y-1.5">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{children}</div>
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" variant="outline">{submitLabel}</Button>
        {saved && <span className="text-xs text-green-700">保存しました</span>}
        {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
      </div>
    </form>
  );
}

export function Card({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border border-gray-200 bg-white p-3">
      {title && <h2 className="text-sm font-semibold text-gray-700">{title}</h2>}
      {children}
    </section>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${label} を削除`}
      className="px-1 text-gray-400 hover:text-red-500"
      onClick={() => {
        if (confirm(`「${label}」を削除しますか？`)) onClick();
      }}
    >
      ✕
    </button>
  );
}
