"use client";

import { useState } from "react";
import { format, isAfter, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Task } from "@/types";
import { getCompletionDate, getPlacedHours } from "@/lib/planner";
import { taskBlockStyle } from "@/lib/taskStyle";
import { getMemberFullName } from "@/lib/member";
import { toIsoDate } from "@/lib/dates";
import { getForecastDate, getTaskVariance } from "@/lib/variance";
import { ActualEntryForm } from "@/components/task/ActualEntryForm";
import { HandoverDialog } from "@/components/task/HandoverDialog";
import { PlacementRow } from "@/components/task/PlacementRow";
import { ProgressControl } from "@/components/task/ProgressControl";
import { VarianceSummary } from "@/components/task/VarianceSummary";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  task: Task;
  onClose: () => void;
  onEdit: () => void;
};

export function TaskPlacementDialog({ task, onClose, onEdit }: Props) {
  const { projects, members, addPlacement, removeTask } = usePlannerStore();
  const today = toIsoDate(new Date());
  const [rowError, setRowError] = useState("");
  const [handoverOpen, setHandoverOpen] = useState(false);

  const assignedMembers = members.filter((m) => task.memberIds?.includes(m.id));

  const [newMemberId, setNewMemberId] = useState(assignedMembers.find((m) => !m.archivedAt)?.id ?? "");
  const [newDate, setNewDate] = useState("");
  const [newHours, setNewHours] = useState(8);

  const project = projects.find((p) => p.id === task.projectId);

  const totalPlaced = getPlacedHours(task);
  const remaining = task.estimatedHours - totalPlaced;
  const completionDate = getCompletionDate(task);
  const isLate = !!completionDate && isAfter(parseISO(completionDate), parseISO(task.deadline));

  const placeableMembers = assignedMembers.filter((m) => !m.archivedAt);
  const memberItems = Object.fromEntries(placeableMembers.map((m) => [m.id, getMemberFullName(m)]));

  const handleAdd = () => {
    if (!newMemberId || !newDate || newHours <= 0) return;
    addPlacement(task.id, { memberId: newMemberId, date: newDate, hours: Math.min(newHours, 8) });
    setNewDate("");
    setNewHours(8);
  };

  const sortedPlacements = [...task.placements].sort(
    (a, b) => a.date.localeCompare(b.date) || a.memberId.localeCompare(b.memberId)
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-full flex-shrink-0"
              style={taskBlockStyle(task.color ?? project?.color ?? "#6366f1", task.texture)}
            />
            {task.title}
          </DialogTitle>
        </DialogHeader>

        {/* Task meta */}
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
          <span>担当:</span>
          {assignedMembers.length === 0 ? (
            <strong>未定</strong>
          ) : (
            assignedMembers.map((m) => (
              <Badge key={m.id} className="text-[10px] text-white" style={{ backgroundColor: m.color }}>
                {getMemberFullName(m)}
              </Badge>
            ))
          )}
          {assignedMembers.length > 0 && task.workStatus !== "done" && (
            <Button variant="outline" size="xs" onClick={() => setHandoverOpen(true)}>
              担当を引き継ぐ
            </Button>
          )}
          <span>期限: <strong>{format(parseISO(task.deadline), "M月d日(E)", { locale: ja })}</strong></span>
          <span>総工数: <strong>{task.estimatedHours}h</strong></span>
          <Badge variant={remaining <= 0 ? "default" : "outline"} className="text-[10px]">
            配置済 {totalPlaced}h / 残 {remaining}h
          </Badge>
          <Badge variant={isLate ? "destructive" : "outline"} className="text-[10px]">
            完了予定:{" "}
            {completionDate
              ? format(parseISO(completionDate), "M月d日(E)", { locale: ja })
              : "未定（未配置）"}
          </Badge>
        </div>

        <VarianceSummary
          variance={getTaskVariance(task, today)}
          forecastDate={getForecastDate(task, today)}
        />
        <ProgressControl task={task} today={today} />

        {/* Existing placements */}
        <div className="space-y-1 max-h-48 overflow-y-auto">
          <p className="text-xs font-medium text-gray-500 mb-1">配置済みの日（予定h / 実績h / 差）</p>
          {sortedPlacements.length === 0 && (
            <p className="text-xs text-gray-400">まだ配置されていません</p>
          )}
          {sortedPlacements.map((p) => (
            <PlacementRow
              key={`${p.memberId}-${p.date}`}
              task={task}
              placement={p}
              today={today}
              onError={setRowError}
            />
          ))}
        </div>
        {rowError && <p className="text-xs text-red-500">{rowError}</p>}

        <ActualEntryForm task={task} today={today} />

        {/* Add new placement */}
        <div className="border-t pt-3 space-y-2">
          <p className="text-xs font-medium text-gray-500">日を追加</p>
          {placeableMembers.length === 0 ? (
            <p className="text-xs text-gray-400">
              担当者が未定のため配置できません。先に「編集」から担当者を割り当ててください。
            </p>
          ) : (
            <div className="flex gap-2 items-end">
              <div className="grid gap-1">
                <Label className="text-xs">担当者</Label>
                <Select
                  items={memberItems}
                  value={newMemberId}
                  onValueChange={(v) => v && setNewMemberId(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {placeableMembers.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{getMemberFullName(m)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex-1 grid gap-1">
                <Label className="text-xs">日付</Label>
                <Input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </div>
              <div className="w-24 grid gap-1">
                <Label className="text-xs">時間 (max 8h)</Label>
                <Input
                  type="number"
                  min={1}
                  max={8}
                  value={newHours}
                  onChange={(e) => setNewHours(Number(e.target.value))}
                />
              </div>
              <Button size="sm" onClick={handleAdd} disabled={!newDate}>
                追加
              </Button>
            </div>
          )}
        </div>

        {handoverOpen && (
          <HandoverDialog task={task} today={today} onClose={() => setHandoverOpen(false)} />
        )}

        {/* Footer */}
        <div className="flex justify-between pt-1">
          <Button
            variant="ghost"
            size="sm"
            className="text-red-500 hover:text-red-600 hover:bg-red-50"
            onClick={() => {
              if (!confirm(`「${task.title}」を削除しますか？ 入力した実績も削除されます。`)) return;
              removeTask(task.id);
              onClose();
            }}
          >
            タスクを削除
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onEdit}>編集</Button>
            <Button size="sm" onClick={onClose}>閉じる</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
