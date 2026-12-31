import { useState } from "react";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { ja } from "date-fns/locale";
import { toIsoDate } from "@/lib/dates";
import {
  addMarks,
  getDueReminders,
  isRead,
  parseMarks,
  READ_KEY,
  Reminder,
  ReadMark,
} from "@/lib/reminder";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const load = (): ReadMark[] => {
  try {
    return parseMarks(localStorage.getItem(READ_KEY));
  } catch {
    return [];
  }
};

function describe(r: Reminder) {
  if (r.kind === "unrecorded") return "実績が未入力の日があります";
  if (r.kind === "overdue") return `期限を${-r.daysLeft!}日過ぎています`;
  return r.daysLeft === 0 ? "今日が期限です" : `期限まであと${r.daysLeft}日です`;
}

export function ReminderBell() {
  const { tasks, projects, settings } = usePlannerStore();
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState(load);
  const today = toIsoDate(new Date());
  const closed = new Set(projects.filter((p) => p.closedOn).map((p) => p.id));
  const unread = getDueReminders(
    tasks.filter((t) => !closed.has(t.projectId)),
    settings,
    today
  ).filter((r) => !isRead(marks, r, today));

  const read = (reminders: Reminder[]) => {
    const next = addMarks(marks, reminders, today);
    setMarks(next);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(next));
    } catch {
      // Without storage the notices simply come back after a reload.
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" aria-label={`お知らせ ${unread.length}件`} onClick={() => setOpen(true)}>
        🔔{unread.length > 0 && <span className="ml-1 rounded-full bg-red-500 px-1.5 text-[10px] text-white">{unread.length}</span>}
      </Button>
      {open && (
        <Dialog open onOpenChange={() => setOpen(false)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>お知らせ</DialogTitle>
            </DialogHeader>
            {unread.length === 0 ? (
              <p className="text-sm text-gray-500">今日のお知らせはありません</p>
            ) : (
              <>
                <ul className="max-h-80 space-y-1 overflow-y-auto">
                  {unread.map((r) => {
                    const task = tasks.find((t) => t.id === r.taskId)!;
                    return (
                      <li key={`${r.taskId}-${r.kind}`} className="flex items-center gap-2 rounded bg-gray-50 px-2 py-1.5 text-xs">
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate">{task.title}</strong>
                          <span className={r.kind === "overdue" ? "text-red-600" : "text-gray-500"}>
                            {describe(r)}（期限 {format(parseISO(task.deadline), "M/d(E)", { locale: ja })}）
                          </span>
                        </span>
                        {r.kind === "unrecorded" && (
                          <Link href="/timesheet" className="text-indigo-600 hover:underline">入力する</Link>
                        )}
                        <Button size="xs" variant="outline" onClick={() => read([r])}>既読</Button>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex justify-end">
                  <Button size="sm" variant="outline" onClick={() => read(unread)}>すべて既読</Button>
                </div>
              </>
            )}
            <p className="text-[11px] text-gray-400">既読にしたお知らせは、翌日にまた表示します。</p>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
