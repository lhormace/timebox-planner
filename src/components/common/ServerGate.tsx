"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { readSession } from "@/lib/readSession";
import { endTrial, isTrial } from "@/lib/trial";
import { chooseAccount, rememberAccount } from "@/lib/accountChoice";
import { EXPIRED_KEY, signOutIfExpired, watchSession } from "@/lib/sessionGuard";
import { supabaseBackend } from "@/lib/repository/supabase";
import { ConflictDialog } from "@/components/common/ConflictDialog";
import { LandingPage } from "@/components/landing/LandingPage";
import { getSupabase, isServerConfigured } from "@/lib/supabase";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { startSync, useServerStatus } from "@/store/serverSync";

const TEXT = {
  saved: "サーバーに保存済み",
  saving: "保存中…",
  error: "保存に失敗しました",
  conflict: "ほかの人の変更と重なったため、選んでください",
};

const TOP = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/`;
const LOGIN = `${TOP}login`;
// Readable without signing in.
const OPEN_PAGES = ["/login", "/help", "/welcome", "/privacy"];

// With a server set up, the app is only shown to someone who has signed in.
export function ServerGate({ children }: { children: ReactNode }) {
  const [checked, setChecked] = useState(!isServerConfigured);
  const [failed, setFailed] = useState(false);
  const [framed, setFramed] = useState(false);
  const { accountName, state, dropped, role } = useServerStatus();
  const [expired, setExpired] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  const path = usePathname().replace(/\/$/, "");
  const [trial, setTrial] = useState(false);
  // Without a sign-in or a trial, the top page is the introduction.
  const outside = signedOut && !trial;
  const introduce = outside && path === "";
  const blocked = outside && !introduce && !OPEN_PAGES.includes(path);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const accountId = useServerStatus((s) => s.accountId);

  const check = useCallback(async () => {
    try {
      // Another site could lay something over the app to steal clicks.
      if (window.top !== window.self) return setFramed(true);
      // Before anything of the account is loaded.
      if (await signOutIfExpired()) return;
      const session = await readSession();
      if (session.phase === "ready") {
        setAccounts(session.accounts);
        await startSync(supabaseBackend(getSupabase()), chooseAccount(session.accounts), session.userId!);
      }
      setExpired(session.phase === "signedOut" && sessionStorage.getItem(EXPIRED_KEY) === "1");
      if (session.phase !== "signedOut") sessionStorage.removeItem(EXPIRED_KEY);
      setSignedOut(session.phase !== "ready");
      // Signing in ends the trial, so signing out returns to the introduction.
      if (session.phase === "ready") endTrial();
      setTrial(isTrial());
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
      // A full load drops the account's data from memory.
      if (event === "SIGNED_OUT") window.location.replace(TOP);
      // Supabase must not be called from inside this callback.
      else if (event !== "TOKEN_REFRESHED") setTimeout(() => void check(), 0);
    });
    const stopWatching = watchSession();
    return () => {
      data.subscription.unsubscribe();
      stopWatching();
    };
  }, [check]);

  useEffect(() => {
    if (blocked) window.location.replace(LOGIN);
  }, [blocked]);

  if (framed) return <p className="p-8 text-sm">ほかのサイトの中では表示できません。直接開いてください。</p>;
  if (failed) {
    return (
      <div className="space-y-3 p-8 text-sm">
        <p role="alert" className="text-red-600">サーバーのデータを読み込めませんでした。</p>
        <button type="button" className="text-indigo-600 underline" onClick={() => window.location.reload()}>もう一度読み込む</button>
        <button type="button" className="ml-4 text-gray-500 underline" onClick={() => void getSupabase().auth.signOut()}>ログアウトする</button>
      </div>
    );
  }
  if (!checked || blocked) return <p className="p-8 text-sm text-gray-500">読み込み中…</p>;

  return (
    <>
      {accountName && (
        <div className={"px-6 py-1 text-xs " + (state === "error" ? "bg-red-100 text-red-700" : "bg-indigo-50 text-indigo-700")} role="status">
          {accounts.length > 1 ? (
            <select
              aria-label="表示するアカウント"
              className="rounded border border-indigo-200 bg-white px-1"
              value={accountId}
              disabled={state !== "saved"}
              onChange={(e) => {
                rememberAccount(e.target.value);
                window.location.reload();
              }}
            >
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : (
            accountName
          )}
          ：{role === "viewer" ? "閲覧のみです。画面で変えても保存されません" : TEXT[state]}
          <Link href="/account" className={cn(buttonVariants({ variant: "outline", size: "xs" }), "ml-3")}>参加者と認証アプリ</Link>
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
      {expired && !accountName && (
        <div className="bg-amber-50 px-6 py-1 text-xs text-amber-800" role="status">
          時間が経過したため、ログアウトしました。もう一度ログインしてください。
        </div>
      )}
      {signedOut && trial && !OPEN_PAGES.includes(path) && (
        <div className="bg-amber-50 px-6 py-1 text-xs text-amber-900" role="status">
          お試し中：データはこのブラウザの中だけに保存します。共有はできません。
          <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "xs" }), "ml-3")}>ログイン</Link>
          <button
            type="button"
            className={cn(buttonVariants({ variant: "outline", size: "xs" }), "ml-3")}
            onClick={() => {
              endTrial();
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is wanted
              window.location.assign(TOP);
            }}
          >
            お試しを終える
          </button>
        </div>
      )}
      {introduce ? <LandingPage /> : children}
      <ConflictDialog />
    </>
  );
}
