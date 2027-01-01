"use client";

import { useRef, useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { buildExport, exportFileName, parseImport, PlannerData } from "@/lib/dataPortability";
import { pickContracts } from "@/lib/contracts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { decryptFile, encryptFile, isEncrypted, MIN_PASSWORD } from "@/lib/fileCrypto";
import { UnlockForm } from "@/components/settings/UnlockForm";
import { useServerStatus } from "@/store/serverSync";
import { ImportSection } from "@/components/settings/ImportSection";

// Far above what the browser can store; reading more would only freeze the page.
// Encrypting adds about a third.
const MAX_IMPORT_BYTES = 14 * 1024 * 1024;

const JSON_ACCEPT = {
  description: "JSON",
  accept: { "application/json": [".json"] },
};

export function DataPortabilitySection() {
  const {
    members,
    projects,
    teams,
    tasks,
    settings,
    baselines,
    taskHistory,
    dependencies,
    phases,
    milestones,
    loadData,
  } = usePlannerStore();
  const store = usePlannerStore();
  // Loading a file into an account is a later step; saving a copy still works.
  const signedIn = useServerStatus((s) => s.accountName !== undefined);
  const amountsOmitted = useServerStatus((s) => s.accountName !== undefined && s.canViewCost === false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileHandleRef = useRef<FileSystemFileHandle | null>(null);
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [locked, setLocked] = useState<string>(); // an encrypted file waiting for its password
  const canSave = password.length >= MIN_PASSWORD && password === repeated;

  const supportsFileSystemAccess =
    typeof window !== "undefined" && typeof window.showSaveFilePicker === "function";

  const currentData: PlannerData = {
    members,
    projects,
    teams,
    tasks,
    settings,
    baselines,
    taskHistory,
    dependencies,
    phases,
    milestones,
    ...pickContracts(store),
  };

  const encrypted = () => encryptFile(JSON.stringify(buildExport(currentData, amountsOmitted)), password);

  const writeToBlob = async () => {
    const blob = new Blob([await encrypted()], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName();
    a.click();
    URL.revokeObjectURL(url);
  };

  const applyImport = async (content: string, secret?: string) => {
    if (isEncrypted(content) && secret === undefined) {
      setLocked(content);
      setError("");
      return;
    }
    try {
      const json = await decryptFile(content, secret ?? "");
      const data = parseImport(json);
      if (!confirm("現在のデータを読み込んだファイルの内容で上書きします。よろしいですか？")) return;
      loadData(data);
      setLocked(undefined);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "読み込みに失敗しました");
    }
  };

  // Without File System Access support, every save is a fresh download and
  // every load is a fresh file picker — there's no persistent "linked" file.
  const handleSave = async () => {
    if (!supportsFileSystemAccess) {
      await writeToBlob();
      return;
    }
    try {
      let handle = fileHandleRef.current;
      if (!handle) {
        handle = await window.showSaveFilePicker!({
          suggestedName: exportFileName(),
          types: [JSON_ACCEPT],
        });
        fileHandleRef.current = handle;
        setLinkedFileName(handle.name);
      }
      const writable = await handle.createWritable();
      await writable.write(await encrypted());
      await writable.close();
      setError("");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setError("ファイルへの保存に失敗しました");
    }
  };

  const handleLoadClick = () => {
    if (!supportsFileSystemAccess) {
      fileInputRef.current?.click();
      return;
    }
    (async () => {
      try {
        const [handle] = await window.showOpenFilePicker!({ types: [JSON_ACCEPT] });
        const file = await handle.getFile();
        if (!(await importFile(file))) return;
        fileHandleRef.current = handle;
        setLinkedFileName(handle.name);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError("ファイルの読み込みに失敗しました");
      }
    })();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await importFile(file);
  };

  // False if the file was refused before reading it.
  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setError("ファイルが大きすぎます（14MBまで）");
      return false;
    }
    await applyImport(await file.text());
    return true;
  }

  return (
    <div className="grid gap-2">
      <Label>データの保存・読み込み</Label>

      <div className="flex gap-2">
        <Input type="password" autoComplete="new-password" aria-label="保存するファイルのパスワード" placeholder={`パスワード（${MIN_PASSWORD}文字以上）`} value={password} onChange={(e) => setPassword(e.target.value)} />
        <Input type="password" autoComplete="new-password" aria-label="パスワードの確認" placeholder="もう一度" value={repeated} onChange={(e) => setRepeated(e.target.value)} />
      </div>
      <p className="text-xs text-gray-400">
        保存するファイルは、このパスワードで暗号化します。忘れると、ファイルは開けません。
      </p>
      {amountsOmitted && (
        <p className="text-xs text-amber-700">
          金額を見る権限がないため、保存するファイルに金額は入りません。完全な控えは、所有者に保存を依頼してください。
        </p>
      )}

      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={handleSave} disabled={!canSave}>
          保存
        </Button>
        {!signedIn && (
          <Button variant="outline" size="sm" className="flex-1" onClick={handleLoadClick}>
            読み込み
          </Button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleFileInputChange}
        />
      </div>

      {locked && <UnlockForm onSubmit={(secret) => void applyImport(locked, secret)} onCancel={() => setLocked(undefined)} />}

      <p className="text-xs text-gray-400">
        {supportsFileSystemAccess
          ? linkedFileName
            ? `連携中のファイル: ${linkedFileName}（「保存」で上書き。このタブを閉じるまで有効）`
            : "「保存」で保存先ファイルを選ぶと、以降はそのファイルに上書き保存されます"
          : "このブラウザではファイルとの連携ができないため、保存のたびにダウンロード、読み込みのたびにファイル選択になります"}
      </p>

      {signedIn && <ImportSection />}

      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
