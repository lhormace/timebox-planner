"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { inviteError, Role, ROLE_LABEL } from "@/lib/invite";
import { getSupabase } from "@/lib/supabase";
import { AuthenticatorSection } from "@/components/account/AuthenticatorSection";
import { useServerStatus } from "@/store/serverSync";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Person = { userId: string; role: Role; canViewCost: boolean; name: string };
type Invitation = { id: string; email: string; role: Role; expiresAt: string };

async function read(accountId: string) {
  const db = getSupabase();
  const [people, names, invitations] = await Promise.all([
    db.from("account_users").select("user_id, role, can_view_cost").eq("account_id", accountId),
    db.from("profiles").select("user_id, display_name"),
    // Only the owner gets any rows.
    db.from("invitations").select("id, email, role, expires_at").eq("account_id", accountId).is("accepted_at", null),
  ]);
  const error = people.error ?? names.error ?? invitations.error;
  if (error) throw error;
  return {
    people: people.data!.map((p): Person => ({
      userId: p.user_id, role: p.role, canViewCost: p.can_view_cost,
      name: names.data!.find((n) => n.user_id === p.user_id)?.display_name ?? "（表示名なし）",
    })),
    invitations: invitations.data!.map((i): Invitation => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expires_at })),
  };
}

export function AccountView() {
  const { accountId, accountName, userId } = useServerStatus();
  const [people, setPeople] = useState<Person[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [canViewCost, setCanViewCost] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    () =>
      accountId
        ? read(accountId).then(
            (r) => {
              setPeople(r.people);
              setInvitations(r.invitations);
            },
            () => setMessage("読み込めませんでした")
          )
        : Promise.resolve(),
    [accountId]
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isOwner = people.find((p) => p.userId === userId)?.role === "owner";

  const invite = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { error } = await getSupabase().functions.invoke("invite", {
      body: { accountId, email, role, canViewCost },
    });
    if (error) {
      const detail = await (error as { context?: Response }).context?.json?.().catch(() => undefined);
      setMessage(inviteError(detail?.error));
    } else {
      setMessage(`${email} に招待のメールを送りました`);
      setEmail("");
    }
    await refresh();
    setBusy(false);
  };

  // A refused change returns no rows rather than an error.
  const change = async (query: PromiseLike<{ data: unknown[] | null; error: unknown }>) => {
    setMessage("");
    const { data, error } = await query;
    if (error || !data?.length) setMessage("変更できませんでした。所有者は1人以上必要です");
    await refresh();
  };
  const person = (id: string) => ({ account_id: accountId!, user_id: id });

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-8">
      <main className="mx-auto max-w-lg space-y-5 rounded-lg border border-gray-200 bg-white p-6 text-sm">
        <Link href="/" className="text-xs text-indigo-600 hover:underline">← タイムラインに戻る</Link>
        <h1 className="text-lg font-bold">参加者と認証アプリ</h1>
        {!accountId ? (
          <p className="text-gray-600">
            <Link href="/login" className="text-indigo-600 underline">ログイン</Link>すると使えます。
          </p>
        ) : (
          <>
            <section className="space-y-2">
              <h2 className="font-semibold">「{accountName}」の参加者</h2>
              <ul className="divide-y">
                {people.map((p) => (
                  <li key={p.userId} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 flex-1 truncate">{p.name}{p.userId === userId && "（自分）"}</span>
                    {isOwner && p.userId !== userId ? (
                      <>
                        <select
                          aria-label={`${p.name}の権限`}
                          className="rounded border px-1 py-0.5"
                          value={p.role}
                          onChange={(e) => void change(getSupabase().from("account_users").update({ role: e.target.value }).match(person(p.userId)).select())}
                        >
                          {Object.entries(ROLE_LABEL).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                        </select>
                        <label className="flex items-center gap-1 text-xs">
                          <input
                            type="checkbox"
                            checked={p.canViewCost}
                            onChange={(e) => void change(getSupabase().from("account_users").update({ can_view_cost: e.target.checked }).match(person(p.userId)).select())}
                          />
                          金額を見せる
                        </label>
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            if (confirm(`「${p.name}」を参加者から外しますか？`)) {
                              void change(getSupabase().from("account_users").delete().match(person(p.userId)).select());
                            }
                          }}
                        >
                          外す
                        </Button>
                      </>
                    ) : (
                      <span className="text-gray-500">{ROLE_LABEL[p.role]}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {isOwner && (
              <>
                <form onSubmit={invite} className="space-y-2 border-t pt-4">
                  <h2 className="font-semibold">招待する</h2>
                  <Input type="email" required aria-label="招待するメールアドレス" placeholder="メールアドレス" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <div className="flex items-center gap-3">
                    <select aria-label="権限" className="rounded border px-1 py-1" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                      <option value="editor">編集者</option>
                      <option value="viewer">閲覧者</option>
                    </select>
                    <label className="flex items-center gap-1 text-xs">
                      <input type="checkbox" checked={canViewCost} onChange={(e) => setCanViewCost(e.target.checked)} />
                      単価や金額を見せる
                    </label>
                  </div>
                  <Button type="submit" size="sm" disabled={busy || !email}>招待のメールを送る</Button>
                </form>
                {invitations.length > 0 && (
                  <section className="space-y-1 border-t pt-4">
                    <h2 className="font-semibold">承認待ち</h2>
                    <ul className="divide-y">
                      {invitations.map((i) => (
                        <li key={i.id} className="flex items-center gap-2 py-2">
                          <span className="min-w-0 flex-1 truncate">{i.email}</span>
                          <span className="text-xs text-gray-500">
                            {ROLE_LABEL[i.role]}・{new Date(i.expiresAt).toLocaleDateString("ja-JP")}まで
                          </span>
                          <Button variant="outline" size="xs" onClick={() => void change(getSupabase().from("invitations").delete().eq("id", i.id).select())}>
                            取り消す
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
            {message && <p role="status" className="text-xs text-gray-700">{message}</p>}
            <AuthenticatorSection />
          </>
        )}
      </main>
    </div>
  );
}
