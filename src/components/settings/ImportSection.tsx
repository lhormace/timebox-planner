"use client";

import { useRef, useState } from "react";
import { omitsAmounts, parseImport, PlannerData } from "@/lib/dataPortability";
import { buildImport, importError, importProblems, readBrowserData, summarize } from "@/lib/repository/importData";
import { supabaseBackend } from "@/lib/repository/supabase";
import { loadAccount } from "@/lib/repository/sync";
import { STORAGE_KEY } from "@/lib/storage";
import { getSupabase } from "@/lib/supabase";
import { useServerStatus } from "@/store/serverSync";
import { usePlannerStore } from "@/store/usePlannerStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { decryptFile, isEncrypted } from "@/lib/fileCrypto";
import { UnlockForm } from "@/components/settings/UnlockForm";

const MAX_BYTES = 14 * 1024 * 1024;

const text = (s: ReturnType<typeof summarize>) =>
  `メンバー${s.members}人、プロジェクト${s.projects}件、タスク${s.tasks}件、予定${s.planned}h、実績${s.actual}h`;

// Moving data into the account, and emptying it. Only while signed in.
export function ImportSection() {
  const { accountName, accountId, userId } = useServerStatus();
  const empty = usePlannerStore(
    (s) => s.members.length + s.projects.length + s.tasks.length + s.teams.length + s.partners.length === 0
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const [locked, setLocked] = useState<string>();

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      console.error(error);
      setMessage(importError(error));
    }
    setBusy(false);
  };

  const bring = (source: PlannerData, withoutAmounts = false) =>
    run(async () => {
      const problems = importProblems(source);
      if (problems.length > 0) return setMessage(`取り込めません。直してから保存し直してください：${problems.join("、")}`);
      const { data, payload } = buildImport(source);
      const expected = summarize(data);
      const question = empty
        ? `次のデータを「${accountName}」に取り込みます。よろしいですか？`
        : `「${accountName}」の今のデータをすべて削除し、次のデータに置き換えます。元に戻せません。よろしいですか？`;
      const warning = withoutAmounts ? "\n※このファイルには金額が入っていません。単価や受注額などは空になります。" : "";
      if (!confirm(`${question}\n${text(expected)}${warning}`)) return;
      const backend = supabaseBackend(getSupabase());
      if (empty) await backend.rpc("import_account_data", { p_account: accountId, p_data: payload });
      else await backend.rpc("replace_account_data", { p_account: accountId, p_name: typed, p_data: payload });
      const saved = summarize((await loadAccount(backend, accountId!, userId!)).data);
      setDone(true);
      setMessage(
        JSON.stringify(saved) === JSON.stringify(expected)
          ? `取り込みました。件数と時間が一致することを確認しました（${text(saved)}）`
          : `取り込みましたが、内容が一致しません。元：${text(expected)}／サーバー：${text(saved)}`
      );
    });

  const fromBrowser = () => {
    const result = readBrowserData(localStorage.getItem(STORAGE_KEY));
    if (!result.ok) return setMessage(result.message);
    void bring(result.value);
  };

  const fromFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) return setMessage("ファイルが大きすぎます（14MBまで）");
    const content = await file.text();
    if (isEncrypted(content)) return setLocked(content);
    await open(content, "");
  };

  const open = async (content: string, password: string) => {
    try {
      const json = await decryptFile(content, password);
      const data = parseImport(json);
      setLocked(undefined);
      await bring(data, omitsAmounts(json));
    } catch (error) {
      setMessage((error as Error).message);
    }
  };

  const clear = () =>
    run(async () => {
      if (!confirm("このアカウントのデータをすべて削除します。元に戻せません。よろしいですか？")) return;
      await supabaseBackend(getSupabase()).rpc("clear_account_data", { p_account: accountId, p_name: typed });
      window.location.reload();
    });

  return (
    <div className="grid gap-2">
      <Label>アカウントへの取り込み</Label>
      {done ? (
        <Button size="sm" onClick={() => window.location.reload()}>画面を読み直す</Button>
      ) : empty ? (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" disabled={busy} onClick={fromBrowser}>
            このブラウザのデータ
          </Button>
          <Button variant="outline" size="sm" className="flex-1" disabled={busy} onClick={() => fileRef.current?.click()}>
            ファイルから
          </Button>
        </div>
      ) : (
        <>
          <p className="text-xs text-gray-400">このアカウントにはデータがあります。取り込むと、今のデータと置き換わります。</p>
          <details className="text-xs">
            <summary className="text-red-600">アカウントのデータを置き換える・すべて削除する</summary>
            <p className="py-1 text-gray-500">元に戻せません。先に「保存」でファイルに残してください。確認のため、アカウント名「{accountName}」を入力してください。</p>
            <div className="flex gap-2">
              <Input aria-label="アカウント名" value={typed} onChange={(e) => setTyped(e.target.value)} />
              <Button variant="outline" size="sm" disabled={busy || typed !== accountName} onClick={() => fileRef.current?.click()}>ファイルで置き換える</Button>
              <Button variant="destructive" size="sm" disabled={busy || typed !== accountName} onClick={clear}>削除</Button>
            </div>
          </details>
        </>
      )}
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          void fromFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {locked && <UnlockForm onSubmit={(password) => void open(locked, password)} onCancel={() => setLocked(undefined)} />}
      {message && <p role="status" className="text-xs text-gray-700">{message}</p>}
    </div>
  );
}
