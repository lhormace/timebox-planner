import { useState, useSyncExternalStore } from "react";
import { BACKUP_KEY, isReadOnly, isSaveFailed, subscribeSaveFailed } from "@/lib/storage";
import { Button } from "@/components/ui/button";

// Shown when saved data couldn't be converted to the current format.
export function StorageNotice() {
  const [backup] = useState(() => localStorage.getItem(BACKUP_KEY));
  const [hidden, setHidden] = useState(false);
  const readOnly = isReadOnly();
  const saveFailed = useSyncExternalStore(subscribeSaveFailed, isSaveFailed, () => false);
  if (saveFailed) {
    return (
      <div role="alert" className="mx-6 my-2 rounded-lg border border-red-300 bg-red-50 px-4 py-2">
        <p className="text-xs text-red-700">
          ブラウザに保存できませんでした（保存領域が足りない可能性があります）。
          「設定」からファイルに保存してください。
        </p>
      </div>
    );
  }
  if (hidden || (backup === null && !readOnly)) return null;

  const download = () => {
    const data = backup ?? localStorage.getItem("timebox-planner") ?? "";
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "timebox-planner-original.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div role="alert" className="mx-6 my-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2">
      <p className="text-xs text-amber-800">
        以前の保存データを読み込めなかったため、初期状態で表示しています。元のデータは消していません。
        {readOnly && "保存領域が足りないため、このまま行う変更は保存されません。"}
      </p>
      <div className="mt-1 flex gap-2">
        <Button variant="outline" size="xs" onClick={download}>元のデータをファイルに保存</Button>
        <Button variant="ghost" size="xs" onClick={() => setHidden(true)}>閉じる</Button>
      </div>
    </div>
  );
}
