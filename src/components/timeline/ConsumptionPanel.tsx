"use client";

import { useState } from "react";
import { Consumption, ConsumptionStatus, listConsumption } from "@/lib/consumption";
import { toIsoDate } from "@/lib/dates";
import { getMemberFullName } from "@/lib/member";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/lib/utils";

const SHOWN = 5;
const HATCH = "repeating-linear-gradient(-45deg, #ef4444 0 3px, #fecaca 3px 6px)";

const LABEL: Record<ConsumptionStatus, { text: (c: Consumption) => string; className: string }> = {
  over: { text: (c) => `▲ 超過 ${c.amount}h`, className: "text-red-700 font-medium" },
  unrecorded: { text: (c) => `✎ 未入力 ${c.amount}日`, className: "text-amber-700" },
  behind: { text: (c) => `◷ 遅れ ${c.amount}h`, className: "text-amber-700 font-medium" },
  slow: { text: () => "◷ 進捗が遅れ", className: "text-amber-700 font-medium" },
  ok: { text: () => "✓ 予定どおり", className: "text-emerald-700" },
  upcoming: { text: () => "これから", className: "text-gray-400" },
};

// The bar's full width is the estimate, or the actual hours once they pass it.
function Bar({ c }: { c: Consumption }) {
  const scale = Math.max(c.estimated, c.actual, 1);
  const pct = (hours: number) => `${Math.min(100, (hours / scale) * 100)}%`;
  return (
    <div
      className="relative h-3.5"
      role="img"
      aria-label={`見積り${c.estimated}時間、実績${c.actual}時間、今日までの予定${c.plannedToDate}時間`}
    >
      <div className="absolute inset-0 rounded bg-gray-200" />
      <div className="absolute inset-y-0 left-0 rounded-l bg-blue-500" style={{ width: pct(Math.min(c.actual, c.estimated)) }} />
      {c.actual > c.estimated && (
        <div className="absolute inset-y-0 right-0" style={{ left: pct(c.estimated), backgroundImage: HATCH }} />
      )}
      <div
        className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-gray-900"
        style={{ left: pct(c.plannedToDate) }}
      />
    </div>
  );
}

export function ConsumptionPanel({
  projectFilterId,
  onTaskClick,
}: {
  projectFilterId?: string;
  onTaskClick: (taskId: string) => void;
}) {
  const { tasks, projects, members } = usePlannerStore();
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const closed = new Set(projects.filter((p) => p.closedOn).map((p) => p.id));
  const rows = listConsumption(
    tasks.filter((t) => !closed.has(t.projectId) && (!projectFilterId || t.projectId === projectFilterId)),
    toIsoDate(new Date())
  );
  if (rows.length === 0) return null;
  const count = (s: ConsumptionStatus) => rows.filter((r) => r.status === s).length;

  return (
    <section className="mx-6 mb-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs" aria-label="消化状況">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" className="font-semibold text-gray-800" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "▼" : "▶"} 消化状況
        </button>
        <span className="text-gray-500">
          超過 {count("over")}・遅れ {count("behind") + count("slow")}・未入力 {count("unrecorded")}
        </span>
        {open && (
          <span className="ml-auto flex flex-wrap items-center gap-x-3 text-gray-500">
            <span><span className="mr-1 inline-block h-2 w-3 rounded-sm bg-blue-500" />使った時間</span>
            <span><span className="mr-1 inline-block h-3 w-0.5 bg-gray-900 align-middle" />今日までの予定</span>
            <span><span className="mr-1 inline-block h-2 w-3" style={{ backgroundImage: HATCH }} />超過</span>
            <span>棒の右端＝見積り</span>
          </span>
        )}
      </div>
      {open && (
        <ul className="mt-1">
          {(all ? rows : rows.slice(0, SHOWN)).map((c) => {
            const project = projects.find((p) => p.id === c.task.projectId);
            const names = members.filter((m) => c.task.memberIds?.includes(m.id)).map(getMemberFullName).join("・");
            return (
              <li key={c.task.id}>
                <button
                  type="button"
                  className="grid w-full grid-cols-[minmax(0,14rem)_minmax(0,1fr)_9rem_7rem] items-center gap-3 rounded py-1 text-left hover:bg-gray-50 max-sm:grid-cols-[minmax(0,1fr)_6rem]"
                  onClick={() => onTaskClick(c.task.id)}
                >
                  <span className="truncate text-gray-800" title={`${project?.name ?? ""}－${c.task.title}（${names}）`}>
                    <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: c.task.color ?? project?.color }} />
                    {c.task.title}
                    <span className="ml-1 text-gray-400">{names}</span>
                  </span>
                  <span className="max-sm:col-span-2 max-sm:row-start-2"><Bar c={c} /></span>
                  <span className="text-right text-gray-500 max-sm:hidden">
                    {c.actual}/{c.estimated}h{c.progressPct !== undefined && `　進捗${Math.round(c.progressPct)}%`}
                  </span>
                  <span className={cn("whitespace-nowrap", LABEL[c.status].className)}>{LABEL[c.status].text(c)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open && rows.length > SHOWN && (
        <button type="button" className="text-indigo-600 underline" onClick={() => setAll(!all)}>
          {all ? "上位だけ表示" : `すべて表示（${rows.length}件）`}
        </button>
      )}
    </section>
  );
}
