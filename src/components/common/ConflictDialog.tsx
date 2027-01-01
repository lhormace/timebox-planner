"use client";

import { useState } from "react";
import { describeConflict } from "@/lib/repository/describe";
import { Side } from "@/lib/repository/merge";
import { useServerStatus } from "@/store/serverSync";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// Shown while two people changed the same value. It closes only by choosing.
export function ConflictDialog() {
  const { conflicts, theirs, resolve } = useServerStatus();
  const [picked, setPicked] = useState<Map<string, Side>>(new Map());
  if (conflicts.length === 0 || !theirs) return null;

  const pick = (ids: string[], side: Side) => setPicked((p) => new Map([...p, ...ids.map((id) => [id, side] as const)]));
  const all = conflicts.map((c) => c.id);
  const complete = all.every((id) => picked.has(id));

  return (
    <Dialog open>
      <DialogContent className="sm:max-w-xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>ほかの人の変更と重なりました</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-gray-600">どちらの値を残すか選んでください。選ぶまで、あなたの変更は保存しません。</p>
        <div className="flex gap-2">
          <Button size="xs" variant="outline" onClick={() => pick(all, "mine")}>すべて自分の値</Button>
          <Button size="xs" variant="outline" onClick={() => pick(all, "theirs")}>すべて相手の値</Button>
        </div>
        <ul className="max-h-80 space-y-2 overflow-y-auto">
          {conflicts.map((c) => {
            const d = describeConflict(c, theirs);
            return (
              <li key={c.id} className="rounded border border-gray-200 p-2 text-xs">
                <p className="font-semibold">{d.what}の{d.item}</p>
                {(["mine", "theirs"] as const).map((side) => (
                  <label key={side} className="flex items-start gap-2 py-0.5">
                    <input type="radio" name={c.id} checked={picked.get(c.id) === side} onChange={() => pick([c.id], side)} />
                    <span className="text-gray-500">{side === "mine" ? "自分" : "相手"}</span>
                    <span className="min-w-0 break-all">{d[side]}</span>
                  </label>
                ))}
              </li>
            );
          })}
        </ul>
        <Button
          disabled={!complete}
          onClick={() => {
            resolve(picked);
            setPicked(new Map());
          }}
        >
          この内容で保存
        </Button>
      </DialogContent>
    </Dialog>
  );
}
