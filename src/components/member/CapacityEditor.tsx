import { useState } from "react";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { getNominalCapacity } from "@/lib/capacity";
import { isIsoDate } from "@/lib/dates";
import { Member } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type CapacityForm = {
  dailyHours: string;
  allocationPct: string;
  timeOff: NonNullable<Member["timeOff"]>;
};

export const toCapacityForm = (member?: Member): CapacityForm => ({
  dailyHours: String(member?.dailyHours ?? 8),
  allocationPct: String(member?.allocationPct ?? 100),
  timeOff: member?.timeOff ?? [],
});

const within = (value: string, min: number, max: number) =>
  value.trim() !== "" && Number(value) >= min && Number(value) <= max;

export function isValidCapacity(form: CapacityForm): boolean {
  return within(form.dailyHours, 0.25, 24) && within(form.allocationPct, 0, 100);
}

// Default values are not stored.
export function fromCapacityForm(form: CapacityForm) {
  const dailyHours = Number(form.dailyHours);
  const allocationPct = Number(form.allocationPct);
  return {
    dailyHours: dailyHours === 8 ? undefined : dailyHours,
    allocationPct: allocationPct === 100 ? undefined : allocationPct,
    timeOff: form.timeOff.length > 0 ? form.timeOff : undefined,
  };
}

export function CapacityEditor({
  form,
  onChange,
}: {
  form: CapacityForm;
  onChange: (patch: Partial<CapacityForm>) => void;
}) {
  const [date, setDate] = useState("");
  const [hours, setHours] = useState(form.dailyHours);
  const valid = isValidCapacity(form);

  const addTimeOff = () => {
    const rest = form.timeOff.filter((t) => t.date !== date);
    onChange({
      timeOff: [...rest, { date, hours: Number(hours) }].sort((a, b) => a.date.localeCompare(b.date)),
    });
    setDate("");
  };

  return (
    <fieldset className="space-y-2 rounded border border-gray-200 p-2">
      <legend className="px-1 text-xs font-medium text-gray-500">稼働できる時間</legend>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <label className="flex items-center gap-1">
          1日の勤務時間
          <Input
            type="number" min={0.25} max={24} step={0.25}
            value={form.dailyHours}
            onChange={(e) => onChange({ dailyHours: e.target.value })}
            className="h-7 w-20 text-xs"
          />
        </label>
        <label className="flex items-center gap-1">
          割合(%)
          <Input
            type="number" min={0} max={100}
            value={form.allocationPct}
            onChange={(e) => onChange({ allocationPct: e.target.value })}
            className="h-7 w-20 text-xs"
          />
        </label>
      </div>
      <p className={valid ? "text-[11px] text-gray-500" : "text-[11px] text-red-500"}>
        {valid
          ? `この仕事に使える時間：1日 ${getNominalCapacity({
              ...({} as Member),
              ...fromCapacityForm(form),
            })}h`
          : "勤務時間は0.25〜24h、割合は0〜100%で入力してください"}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-gray-600">休み</span>
        <Input type="date" aria-label="休みの日" value={date} onChange={(e) => setDate(e.target.value)} className="h-7 w-36 text-xs" />
        <Input type="number" aria-label="休みの時間" min={0.25} max={24} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} className="h-7 w-20 text-xs" />
        <Button type="button" size="xs" variant="outline" onClick={addTimeOff} disabled={!isIsoDate(date) || !within(hours, 0.25, 24)}>
          休みを追加
        </Button>
      </div>
      {form.timeOff.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {form.timeOff.map((t) => (
            <li key={t.date} className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px]">
              {format(parseISO(t.date), "M/d(E)", { locale: ja })} {t.hours}h
              <button
                type="button"
                aria-label={`${t.date}の休みを削除`}
                onClick={() => onChange({ timeOff: form.timeOff.filter((x) => x.date !== t.date) })}
                className="ml-1 text-gray-400 hover:text-red-500"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
