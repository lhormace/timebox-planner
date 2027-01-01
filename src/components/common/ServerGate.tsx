"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
import { readSession } from "@/lib/readSession";
import { supabaseBackend } from "@/lib/repository/supabase";
import { ConflictDialog } from "@/components/common/ConflictDialog";
import { getSupabase, isServerConfigured } from "@/lib/supabase";
import { startSync, useServerStatus } from "@/store/serverSync";

const TEXT = {
  saved: "サーバーに保存済み",
  saving: "保存中…",
  error: "保存に失敗しました",
  conflict: "ほかの人の変更と重なったため、選んでください",
};

// Shows the app only once it is clear where its data lives.
export function ServerGate({ children }: { children: ReactNode }) {
  const [checked, setChecked] = useState(!isServerConfigured);
  const [failed, setFailed] = useState(false);
  const { accountName, state, dropped } = useServerStatus();

  const check = useCallback(async () => {
    try {
      const session = await readSession();
      if (session.phase === "ready") {
        await startSync(supabaseBackend(getSupabase()), session.accounts[0], session.userId!);
      }
      setChecked(true);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!isServerConfigured) return;
    // The first event reports the sign-in this browser already has.
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      // Reloading drops the account's data from memory.
      if (event === "SIGNED_OUT") window.location.reload();
      // Supabase must not be called from inside this callback.
      else if (event !== "TOKEN_REFRESHED") setTimeout(() => void check(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [check]);

  if (failed) {
    return (
      <div className="space-y-3 p-8 text-sm">
        <p role="alert" className="text-red-600">サーバーのデータを読み込めませんでした。</p>
        <button type="button" className="text-indigo-600 underline" onClick={() => window.location.reload()}>もう一度読み込む</button>
        <button type="button" className="ml-4 text-gray-500 underline" onClick={() => void getSupabase().auth.signOut()}>ログアウトする</button>
      </div>
    );
  }
  if (!checked) return <p className="p-8 text-sm text-gray-500">読み込み中…</p>;

  return (
    <>
      {accountName && (
        <div className={"px-6 py-1 text-xs " + (state === "error" ? "bg-red-100 text-red-700" : "bg-indigo-50 text-indigo-700")} role="status">
          {accountName}：{TEXT[state]}
          {dropped > 0 && (
            <span className="ml-2 text-red-600">
              削除されたものに追加した内容が{dropped}件あり、保存できませんでした。
              <button type="button" className="ml-1 underline" onClick={() => useServerStatus.setState({ dropped: 0 })}>閉じる</button>
            </span>
          )}
          {state === "error" && (
            <>
              。直前の変更は保存されていない可能性があります。
              <button type="button" className="ml-1 underline" onClick={() => window.location.reload()}>サーバーから読み直す</button>
            </>
          )}
        </div>
      )}
      {children}
      <ConflictDialog />
    </>
  );
}
