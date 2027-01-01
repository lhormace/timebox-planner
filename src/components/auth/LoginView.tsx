"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { readSession, Session } from "@/lib/readSession";
import { getSupabase, isServerConfigured } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { AccountStep, EnrollStep, PasswordStep, ProfileStep, TotpStep } from "@/components/auth/AuthSteps";

export function LoginView() {
  const [session, setSession] = useState<Session>({ phase: "loading", accounts: [] });

  const refresh = useCallback(
    () =>
      readSession().then(setSession, () =>
        setSession({ phase: "loading", accounts: [], failed: true })
      ),
    []
  );
  useEffect(() => {
    if (isServerConfigured) void refresh();
  }, [refresh]);

  const signOut = async () => {
    await getSupabase().auth.signOut();
    await refresh();
  };

  const step = () => {
    switch (session.phase) {
      case "signedOut":
        return <PasswordStep done={refresh} />;
      case "needsEnroll":
        return <EnrollStep done={refresh} />;
      case "needsTotp":
        return <TotpStep done={refresh} />;
      case "needsProfile":
        return <ProfileStep done={refresh} userId={session.userId!} />;
      case "needsAccount":
        return <AccountStep done={refresh} />;
      case "ready":
        return (
          <div className="space-y-2 text-sm">
            <h2 className="text-base font-bold">ログインしました</h2>
            <p>アカウント：{session.accounts.map((a) => a.name).join("、")}</p>
            <p className="text-xs text-gray-500">ログイン中のデータは、サーバーに保存します。このブラウザに保存していたデータは残っていて、ログアウトすると表示されます。</p>
          </div>
        );
      default:
        return session.failed ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-red-600">状態を読み込めませんでした</p>
            <Button size="sm" onClick={() => void refresh()}>もう一度読み込む</Button>
          </div>
        ) : (
          <p className="text-sm text-gray-500">読み込み中…</p>
        );
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10">
      <main className="mx-auto max-w-sm space-y-4 rounded-lg border border-gray-200 bg-white p-6">
        {isServerConfigured ? step() : <p className="text-sm text-gray-600">サーバー保存は、まだ使えません。</p>}
        <div className="flex items-center justify-between border-t pt-3 text-xs">
          <Link href="/" className="text-indigo-600 hover:underline">← タイムラインに戻る</Link>
          {session.email && (
            <button type="button" onClick={() => void signOut()} className="text-gray-500 hover:underline">
              ログアウト（{session.email}）
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
