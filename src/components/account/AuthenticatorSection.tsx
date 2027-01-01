"use client";

import { useCallback, useEffect, useState } from "react";
import { EnrollStep } from "@/components/auth/AuthSteps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSupabase } from "@/lib/supabase";

type Factor = { id: string; name: string; addedOn: string };

// A second app, so that losing one phone doesn't lock the person out.
export function AuthenticatorSection() {
  const [factors, setFactors] = useState<Factor[]>();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(
    () =>
      getSupabase().auth.mfa.listFactors().then(({ data, error }) => {
        if (error) return setMessage("認証アプリの一覧を読み込めませんでした");
        setFactors(
          data.totp.map((f) => ({
            id: f.id,
            // The first one is registered at sign-in, before there is a name to ask for.
            name: !f.friendly_name || f.friendly_name.startsWith("totp-") ? "最初に登録したアプリ" : f.friendly_name,
            addedOn: new Date(f.created_at).toLocaleDateString("ja-JP"),
          }))
        );
      }),
    []
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const remove = async (factor: Factor) => {
    if (!confirm(`「${factor.name}」を解除しますか？ このアプリの数字では、ログインできなくなります。`)) return;
    setMessage("");
    // Look again: another screen may have removed the other one meanwhile.
    const { data } = await getSupabase().auth.mfa.listFactors();
    if ((data?.totp.length ?? 0) < 2) {
      setMessage("最後の1つは解除できません");
    } else {
      const { error } = await getSupabase().auth.mfa.unenroll({ factorId: factor.id });
      setMessage(error ? "解除できませんでした" : `「${factor.name}」を解除しました`);
    }
    await refresh();
  };

  const trimmed = name.trim();
  const taken = factors?.some((f) => f.name === trimmed);

  return (
    <section className="space-y-2 border-t pt-4">
      <h2 className="font-semibold">認証アプリ</h2>
      {factors?.length === 1 && !adding && (
        <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
          登録が1つだけです。スマートフォンをなくすとログインできなくなるため、別の端末やパスワード管理ソフトにも登録してください。
        </p>
      )}
      <ul className="divide-y">
        {factors?.map((f) => (
          <li key={f.id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className="text-xs text-gray-500">{f.addedOn}</span>
            {factors.length > 1 && (
              <Button variant="outline" size="xs" onClick={() => void remove(f)}>解除</Button>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="space-y-2 rounded border p-3">
          <EnrollStep
            name={trimmed}
            done={async () => {
              setAdding(false);
              setName("");
              setMessage(`「${trimmed}」を登録しました。次のログインから使えます`);
              await refresh();
            }}
          />
          <button type="button" className="text-xs text-gray-500 hover:underline" onClick={() => setAdding(false)}>やめる</button>
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMessage("");
            setAdding(true);
          }}
        >
          <Input aria-label="予備の認証アプリの名前" placeholder="名前（例：予備のスマートフォン）" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={!factors || !trimmed || taken || trimmed.startsWith("totp-")}>予備を追加</Button>
        </form>
      )}
      {taken && !adding && <p className="text-xs text-red-600">同じ名前が登録されています</p>}
      {message && <p role="status" className="text-xs text-gray-700">{message}</p>}
    </section>
  );
}
