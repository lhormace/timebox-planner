"use client";

import { Textarea } from "@/components/ui/textarea";
import { WorkStatusSelect } from "@/components/task/WorkStatusSelect";
import { toIsoDate } from "@/lib/dates";
import { parseDays } from "@/lib/reminder";
import { PRIORITY_LABEL } from "@/lib/taskSearch";
import { Priority } from "@/types";
import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Task } from "@/types";
import { cn } from "@/lib/utils";
import { getMemberFullName } from "@/lib/member";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TASK_COLOR_PALETTE,
  TASK_TEXTURES,
  randomTaskColor,
  randomTaskTexture,
  taskBlockStyle,
} from "@/lib/taskStyle";
import { DependencyEditor } from "@/components/task/DependencyEditor";

type Props = {
  open: boolean;
  task?: Task;
  onClose: () => void;
};

const parseTags = (text: string) => [
  ...new Set(text.split(/[,、，]/).map((t) => t.trim()).filter(Boolean)),
];

export function TaskDialog({ open, task, onClose }: Props) {
  const { tasks, members, projects, phases, addTask, updateTask } = usePlannerStore();
  const isEdit = !!task;

  const [title, setTitle] = useState(task?.title ?? "");
  const [projectId, setProjectId] = useState(
    task?.projectId ?? projects.find((p) => !p.closedOn)?.id ?? ""
  );
  const [memberIds, setMemberIds] = useState<string[]>(task?.memberIds ?? []);
  const [estimatedHours, setEstimatedHours] = useState(task?.estimatedHours ?? 8);
  const [phaseId, setPhaseId] = useState(task?.phaseId ?? "");
  const [deadline, setDeadline] = useState(task?.deadline ?? "");
  const [color, setColor] = useState(task?.color ?? randomTaskColor());
  const [texture, setTexture] = useState(task?.texture ?? randomTaskTexture());
  const [error, setError] = useState("");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? "medium");
  const [description, setDescription] = useState(task?.description ?? "");
  const [tags, setTags] = useState(task?.tags.join(", ") ?? "");
  const [remind, setRemind] = useState(task?.reminderDaysBefore?.length !== 0);
  const [remindDays, setRemindDays] = useState(task?.reminderDaysBefore?.join(", ") ?? "");

  // A closed project takes no new work, but a task in it can still be edited.
  const choices = projects.filter((p) => !p.closedOn || p.id === task?.projectId);
  const projectItems = Object.fromEntries(choices.map((p) => [p.id, p.name]));
  const textureItems = Object.fromEntries(TASK_TEXTURES.map((t) => [t.value, t.label]));

  const projectPhases = phases
    .filter((p) => p.projectId === projectId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  // Child phases are listed under their parent.
  const phaseOptions = projectPhases
    .filter((p) => !p.parentId)
    .flatMap((p) => [
      { id: p.id, label: p.name },
      ...projectPhases
        .filter((c) => c.parentId === p.id)
        .map((c) => ({ id: c.id, label: `${p.name} ＞ ${c.name}` })),
    ]);
  const chosenPhase = phaseOptions.some((p) => p.id === phaseId) ? phaseId : "";

  const toggleMember = (id: string) => {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  };

  const isDuplicateTitle = (candidate: string) =>
    tasks.some(
      (t) =>
        t.id !== task?.id &&
        t.projectId === projectId &&
        t.title.trim().toLowerCase() === candidate.trim().toLowerCase()
    );

  const handleSubmit = () => {
    if (!title || !projectId || !deadline) return;
    if (isDuplicateTitle(title)) {
      setError("同じプロジェクト内に同じ名前のタスクが既に存在します");
      return;
    }
    // Blank days mean the default from the settings; an empty list means none.
    const extras = {
      priority,
      description: description.trim() || undefined,
      tags: parseTags(tags),
      reminderDaysBefore: !remind ? [] : parseDays(remindDays),
    };
    if (isEdit && task) {
      updateTask(task.id, {
        title,
        projectId,
        memberIds: memberIds.length > 0 ? memberIds : undefined,
        estimatedHours,
        deadline,
        color,
        texture,
        phaseId: chosenPhase || undefined,
        ...extras,
      });
    } else {
      addTask({
        id: uuidv4(),
        title,
        projectId,
        estimatedHours,
        deadline,
        placements: [],
        workStatus: "todo",
        ...extras,
        color,
        texture,
        ...(chosenPhase && { phaseId: chosenPhase }),
      });
    }
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "タスクを編集" : "タスクを追加"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label>プロジェクト</Label>
            <Select items={projectItems} value={projectId} onValueChange={(v) => v && setProjectId(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {choices.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {phaseOptions.length > 0 && (
            <label className="grid gap-1.5">
              <span className="text-sm font-medium">工程</span>
              <select
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                value={chosenPhase}
                onChange={(e) => setPhaseId(e.target.value)}
              >
                <option value="">工程なし</option>
                {phaseOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
          )}
          <div className="grid gap-1.5">
            <Label>タスク名</Label>
            <Input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError("");
              }}
              placeholder="例: API設計"
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
          </div>
          {isEdit && (
            <div className="grid gap-1.5">
              <Label>担当者（複数選択可）</Label>
              <div className="flex flex-wrap gap-1.5">
                {members.length === 0 && (
                  <p className="text-xs text-gray-400">メンバーがいません</p>
                )}
                {members
                  .filter((m) => !m.archivedAt || memberIds.includes(m.id))
                  .map((m) => {
                  const selected = memberIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMember(m.id)}
                      className={cn(
                        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                        selected
                          ? "border-transparent text-white"
                          : "border-gray-300 text-gray-600 hover:bg-gray-50"
                      )}
                      style={selected ? { backgroundColor: m.color } : undefined}
                    >
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: selected ? "white" : m.color }}
                      />
                      {getMemberFullName(m)}
                    </button>
                  );
                })}
              </div>
              {memberIds.length === 0 && (
                <p className="text-xs text-gray-400">未選択のまま保存すると担当未定になります</p>
              )}
            </div>
          )}
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between">
              <Label>色・テクスチャ</Label>
              <span
                className="w-16 h-6 rounded border border-gray-200"
                style={taskBlockStyle(color, texture)}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TASK_COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="w-6 h-6 rounded-full transition-transform hover:scale-110"
                  style={{
                    backgroundColor: c,
                    outline: color === c ? "2px solid #1f2937" : "2px solid transparent",
                    outlineOffset: "2px",
                  }}
                  onClick={() => setColor(c)}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-6 h-6 rounded-full cursor-pointer border-0 p-0 bg-transparent"
                title="カスタムカラー"
              />
            </div>
            <Select
              items={textureItems}
              value={texture}
              onValueChange={(v) => v && setTexture(v as typeof texture)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TASK_TEXTURES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>総工数 (時間)</Label>
              <Input
                type="number"
                min={1}
                max={999}
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(Number(e.target.value))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>期限</Label>
              <Input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1.5">
              <span className="text-sm font-medium">優先度</span>
              <select className="h-8 rounded-lg border border-input bg-background px-2 text-sm" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            {task && (
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">ステータス（すぐに反映）</span>
                <WorkStatusSelect task={task} today={toIsoDate(new Date())} />
              </div>
            )}
          </div>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">説明</span>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">タグ（「,」で区切る）</span>
            <Input value={tags} onChange={(e) => setTags(e.target.value)} />
          </label>
          <div className="grid gap-1.5">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
              期限を知らせる
            </label>
            {remind && (
              <Input aria-label="期限の何日前に知らせるか" value={remindDays} onChange={(e) => setRemindDays(e.target.value)} placeholder="何日前に知らせるか（空欄は設定の値。例: 7, 1）" />
            )}
          </div>
          {task && <DependencyEditor task={task} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>キャンセル</Button>
          <Button onClick={handleSubmit} disabled={!title || !deadline}>
            {isEdit ? "保存" : "追加"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
