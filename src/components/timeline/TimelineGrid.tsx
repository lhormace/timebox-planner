"use client";

import { useMemo, useRef, useState, useEffect, useCallback } from "react";
import { addDays, format, parseISO, isAfter } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Task } from "@/types";
import { cn } from "@/lib/utils";
import { layoutBlock, layoutRow } from "@/lib/blockLayout";
import { roundHours } from "@/lib/dates";
import { withPartnerSchedule } from "@/lib/acceptance";
import { toIsoDate } from "@/lib/dates";
import { findViolations } from "@/lib/dependency";
import { getCapacity, getNominalCapacity, getTimeOff, isOverCapacity } from "@/lib/capacity";
import { PlacementBlock } from "@/components/timeline/PlacementBlock";
import { businessDayTarget, FIT_TO_SCREEN_DAY_CAP } from "@/lib/viewRange";
import { isNonWorkingDay, getDayColor } from "@/lib/calendar";
import { getMemberFullName } from "@/lib/member";

type DragState = { taskId: string; memberId: string; hours: number };

type Props = {
  startDate: Date;
  rangeDays: number;
  businessDaysOnly: boolean;
  projectFilterId?: string;
  onCellClick: (memberId: string, date: string) => void;
  onTaskClick: (taskId: string) => void;
};

export function TimelineGrid({
  startDate,
  rangeDays,
  businessDaysOnly,
  projectFilterId,
  onCellClick,
  onTaskClick,
}: Props) {
  const { members, tasks: allTasks, projects, settings, dependencies, addPlacement } =
    usePlannerStore();
  const contracts = usePlannerStore();
  const scheduleTasks = withPartnerSchedule(allTasks, contracts, settings, toIsoDate(new Date()));
  const early = new Set(
    findViolations(scheduleTasks, dependencies, settings).map((v) => v.successorId)
  );
  const tasks = projectFilterId ? allTasks.filter((t) => t.projectId === projectFilterId) : allTasks;

  // Use a ref so mouseenter handlers always see the latest drag state
  const draggingRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);

  const days = useMemo(() => {
    const result: Date[] = [];
    let cursor = startDate;
    const target = businessDaysOnly ? businessDayTarget(rangeDays) : rangeDays;
    while (result.length < target) {
      if (!businessDaysOnly || !isNonWorkingDay(cursor, settings)) result.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return result;
  }, [startDate, rangeDays, businessDaysOnly, settings]);

  // Clear drag on mouseup anywhere in the document
  useEffect(() => {
    const stop = () => {
      draggingRef.current = null;
      setDragging(null);
    };
    document.addEventListener("mouseup", stop);
    return () => document.removeEventListener("mouseup", stop);
  }, []);

  const startDrag = useCallback((taskId: string, memberId: string, hours: number) => {
    const state: DragState = { taskId, memberId, hours };
    draggingRef.current = state;
    setDragging(state);
  }, []);

  const handleCellEnter = useCallback((memberId: string, dateStr: string) => {
    const d = draggingRef.current;
    if (!d || d.memberId !== memberId) return;
    addPlacement(d.taskId, { memberId, date: dateStr, hours: d.hours });
  }, [addPlacement]);

  // The member's tasks and placements on one day.
  const getCell = (memberId: string, date: string) =>
    tasks.flatMap((task) => {
      if (!task.memberIds?.includes(memberId)) return [];
      const placement = task.placements.find((p) => p.memberId === memberId && p.date === date);
      return placement ? [{ task, placement }] : [];
    });

  const isOverDeadline = (task: Task, date: Date) =>
    isAfter(date, parseISO(task.deadline));

  // Column widths are expressed as fractions of a shared unit count so they
  // sum to 100% of the reference span — the grid fits the viewport up to
  // FIT_TO_SCREEN_DAY_CAP days. Beyond that, column width stays pinned at
  // the cap's density and the table scrolls horizontally instead of
  // compressing further. The member column is worth a few day-columns.
  const MEMBER_COL_UNITS = 3;
  const widthReferenceDays = Math.min(days.length, FIT_TO_SCREEN_DAY_CAP);
  const widthReferenceUnits = widthReferenceDays + MEMBER_COL_UNITS;
  const memberColPercent = (MEMBER_COL_UNITS / widthReferenceUnits) * 100;
  const dayColPercent = (1 / widthReferenceUnits) * 100;
  const needsHorizontalScroll = days.length > FIT_TO_SCREEN_DAY_CAP;
  const tableWidthPercent = needsHorizontalScroll
    ? ((days.length + MEMBER_COL_UNITS) / widthReferenceUnits) * 100
    : 100;
  const showWeekdayLabel = widthReferenceDays <= 14;
  const denseHeader = widthReferenceDays > 31;

  return (
    <div className={cn(needsHorizontalScroll && "overflow-x-auto", dragging && "select-none")}>
      <table
        className="border-collapse text-xs table-fixed"
        style={{ width: `${tableWidthPercent}%` }}
      >
        <colgroup>
          <col style={{ width: `${memberColPercent}%` }} />
          {days.map((d) => (
            <col key={d.toISOString()} style={{ width: `${dayColPercent}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-white border border-gray-200 px-3 py-2 text-left font-semibold text-gray-600">
              メンバー
            </th>
            {days.map((d) => {
              const nonWorking = isNonWorkingDay(d, settings);
              const dayColor = getDayColor(d, settings);
              return (
                <th
                  key={d.toISOString()}
                  className={cn(
                    "border border-gray-200 px-0 sm:px-0.5 py-2 text-center font-normal overflow-hidden",
                    denseHeader && "px-0",
                    dayColor === "saturday" && "bg-blue-50 text-blue-600",
                    dayColor === "sunday-or-holiday" && "bg-red-50 text-red-600",
                    dayColor === "normal" && (nonWorking ? "bg-gray-50 text-gray-400" : "bg-white text-gray-600")
                  )}
                >
                  <div className={cn("font-semibold truncate", denseHeader ? "text-[9px]" : "text-[9px] sm:text-xs")}>
                    {format(d, denseHeader ? "d" : "M/d")}
                  </div>
                  {showWeekdayLabel && (
                    <div className="text-[10px]">{format(d, "E", { locale: ja })}</div>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {members.filter((m) => !m.archivedAt).map((member) => {
            const cells = days.map((d) => getCell(member.id, format(d, "yyyy-MM-dd")));
            const capacities = days.map((d) => getCapacity(member, format(d, "yyyy-MM-dd"), settings));
            // Days off keep the usual line so the grid doesn't jump.
            const lines = capacities.map((c, i) =>
              isNonWorkingDay(days[i], settings) ? getNominalCapacity(member) : c
            );
            const row = layoutRow(cells.map((cell) => cell.map((c) => c.placement)), lines);
            return (
            <tr key={member.id}>
              <td className="sticky left-0 z-10 bg-white border border-gray-200 px-3 py-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: member.color }}
                  />
                  <div className="min-w-0">
                    <p className="font-medium text-gray-700 truncate leading-tight">
                      {getMemberFullName(member)}
                    </p>
                    {member.title && (
                      <p className="text-[10px] text-gray-400 truncate leading-tight">{member.title}</p>
                    )}
                  </div>
                </div>
              </td>
              {days.map((d, dayIndex) => {
                const dateStr = format(d, "yyyy-MM-dd");
                const nonWorking = isNonWorkingDay(d, settings);
                const dayColor = getDayColor(d, settings);
                const cell = cells[dayIndex];
                const usedHours = roundHours(cell.reduce((s, c) => s + c.placement.hours, 0));
                const actualHours = roundHours(
                  cell.reduce((s, c) => s + (c.placement.actualHours ?? 0), 0)
                );
                const hasActual = cell.some((c) => c.placement.actualHours !== undefined);
                const capacity = capacities[dayIndex];
                const isOver = isOverCapacity(member, dateStr, usedHours, settings);
                const timeOff = nonWorking ? 0 : getTimeOff(member, dateStr);
                const isDragTarget = dragging?.memberId === member.id;

                return (
                  <td
                    key={dateStr}
                    className={cn(
                      "border border-gray-200 p-0 align-top transition-colors relative",
                      !dragging && "cursor-pointer hover:bg-blue-50",
                      isDragTarget && "cursor-crosshair hover:bg-indigo-50",
                      dayColor === "saturday" && "bg-blue-50/40",
                      dayColor === "sunday-or-holiday" && "bg-red-50/40",
                      dayColor === "normal" && nonWorking && "bg-gray-50",
                      isOver && "bg-red-50"
                    )}
                    style={{ height: row.heightPx }}
                    onClick={() => !dragging && onCellClick(member.id, dateStr)}
                    onMouseEnter={() => handleCellEnter(member.id, dateStr)}
                  >
                    <div className="absolute inset-0 flex flex-col-reverse overflow-hidden">
                      {cell.map(({ task, placement }) => {
                        const layout = layoutBlock(placement);
                        const hours = placement.hours;
                        const project = projects.find((p) => p.id === task.projectId);
                        const isThisDragging = dragging?.taskId === task.id;
                        const name = `${project?.name ?? ""}－${task.title}${early.has(task.id) ? "（⚠ 先行未完了）" : ""}`;
                        return (
                          <PlacementBlock
                            key={task.id}
                            layout={layout}
                            pending={
                              placement.actualHours !== undefined ? undefined
                              : dateStr < toIsoDate(new Date()) ? "unrecorded" : "future"
                            }
                            color={task.color ?? project?.color ?? "#6366f1"}
                            texture={task.texture}
                            projectName={project?.name ?? ""}
                            taskTitle={early.has(task.id) ? `⚠ ${task.title}` : task.title}
                            title={
                              dragging
                                ? `ドラッグして延伸中: ${name}`
                                : `${name} (${layout.label}) — ${hours > 0 ? "ドラッグ: 延伸 / " : ""}クリック: 配置管理`
                            }
                            className={cn(
                              !dragging && "cursor-pointer hover:brightness-90 active:brightness-75",
                              isThisDragging && "cursor-crosshair brightness-110 ring-2 ring-white ring-inset",
                              isOverDeadline(task, d) && "outline outline-1 outline-red-500 outline-offset-[-1px]"
                            )}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              // Unplanned work has no plan to extend.
                              if (hours > 0) startDrag(task.id, member.id, hours);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!dragging) onTaskClick(task.id);
                            }}
                          />
                        );
                      })}
                    </div>
                    <div
                      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-400/60"
                      style={{ bottom: Math.max(0, row.capacityLinesPx[dayIndex] - 1) }}
                    />
                    <div className={cn(
                      "absolute bottom-0 right-0.5 text-[9px] z-10 rounded-sm bg-white/80 px-0.5",
                      isOver || isOverCapacity(member, dateStr, actualHours, settings)
                        ? "text-red-600 font-bold"
                        : "text-gray-500"
                    )}>
                      {hasActual ? `${actualHours}/${usedHours}h` : `${usedHours}/${capacity}h`}
                      {timeOff > 0 && ` 休${timeOff}h`}
                    </div>
                  </td>
                );
              })}
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
