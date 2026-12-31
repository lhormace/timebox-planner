import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { getMemberFullName } from "@/lib/member";
import { roundHours } from "@/lib/dates";
import { Placement, Task } from "@/types";
import { Input } from "@/components/ui/input";
import { diffColor, signed } from "@/components/task/VarianceSummary";

type Props = {
  task: Task;
  placement: Placement;
  today: string;
  onError: (message: string) => void;
};

export function PlacementRow({ task, placement: p, today, onError }: Props) {
  const { members, removePlacement, recordActual, clearActual, setPlacementHours, movePlacement } =
    usePlannerStore();
  const member = members.find((m) => m.id === p.memberId);
  const name = member ? getMemberFullName(member) : "不明";
  const date = format(parseISO(p.date), "M月d日(E)", { locale: ja });
  const diff = p.actualHours === undefined ? undefined : roundHours(p.actualHours - p.hours);
  const unrecorded = p.actualHours === undefined && p.date < today;

  // A value that can't be saved is put back to what it was.
  const commitHours = (input: HTMLInputElement) => {
    if (input.value === String(p.hours)) return;
    const value = Number(input.value);
    if (value > 0 && value <= 24) {
      setPlacementHours(task.id, p.memberId, p.date, value);
      onError("");
    } else {
      input.value = String(p.hours);
      onError("予定は0より大きく24h以下で入力してください");
    }
  };

  const commitActual = (input: HTMLInputElement) => {
    const previous = String(p.actualHours ?? "");
    if (input.value === previous && !input.validity.badInput) return;
    if (input.value === "" && !input.validity.badInput) {
      clearActual(task.id, p.memberId, p.date);
      onError("");
      return;
    }
    const value = input.value === "" ? NaN : Number(input.value);
    const result = recordActual(task.id, p.memberId, p.date, value, today);
    if (result.ok) {
      onError("");
    } else {
      input.value = previous;
      onError(result.message);
    }
  };

  const remove = () => {
    if (p.actualHours !== undefined && !confirm(`${name}の${date}の予定と実績を削除しますか？`)) {
      return;
    }
    removePlacement(task.id, p.memberId, p.date);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded bg-gray-50 px-3 py-1.5">
      <span className="flex items-center gap-1.5 text-sm">
        <span
          className="h-2 w-2 flex-shrink-0 rounded-full"
          style={{ backgroundColor: member?.color }}
        />
        <select
          aria-label={`${date}の担当者`}
          value={p.memberId}
          onChange={(e) => {
            const result = movePlacement({
              taskId: task.id,
              date: p.date,
              fromId: p.memberId,
              toId: e.target.value,
            });
            onError(result.ok ? "" : result.message);
          }}
          className="cursor-pointer rounded border border-transparent bg-transparent hover:border-gray-300"
        >
          {members
            .filter((m) => !m.archivedAt || m.id === p.memberId)
            .map((m) => (
              <option key={m.id} value={m.id}>{getMemberFullName(m)}</option>
            ))}
        </select>
        ・ {date}
      </span>
      <div className="ml-auto flex items-center gap-2">
        {unrecorded && <span className="text-[10px] text-amber-600">未入力</span>}
        {p.hours === 0 ? (
          <span className="w-16 text-center text-[11px] text-gray-500">予定外</span>
        ) : (
          <Input
            key={`hours-${p.hours}`}
            type="number"
            min={0.25}
            max={24}
            step={0.25}
            aria-label={`${name} ${date}の予定時間`}
            defaultValue={p.hours}
            onBlur={(e) => commitHours(e.currentTarget)}
            className="h-6 w-16 px-1.5 text-xs font-medium"
          />
        )}
        <span className="text-gray-300">/</span>
        <Input
          key={`actual-${p.actualHours}`}
          type="number"
          min={0}
          max={24}
          step={0.25}
          placeholder="実績"
          aria-label={`${name} ${date}の実績時間`}
          defaultValue={p.actualHours ?? ""}
          disabled={p.date > today}
          onBlur={(e) => commitActual(e.currentTarget)}
          className="h-6 w-16 px-1.5 text-xs"
        />
        <span className={`w-10 text-right text-[11px] ${diff === undefined ? "" : diffColor(diff)}`}>
          {diff === undefined ? "−" : `${signed(diff)}h`}
        </span>
        <button
          type="button"
          onClick={remove}
          aria-label={`${name} ${date}の配置を削除`}
          className="px-1 text-xs text-gray-400 hover:text-red-500"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
