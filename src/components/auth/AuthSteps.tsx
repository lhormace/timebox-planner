"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { CODE_FAILED, readCode, SIGN_IN_FAILED } from "@/lib/session";
import { getSupabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Each step calls `done` when the server has accepted it.
type Step = { done: () => Promise<void> };

function StepForm(props: {
  title: string;
  submit: string;
  action: () => Promise<string | void>;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setError((await props.action()) ?? "");
    } catch {
      setError("通信に失敗しました。時間をおいて、もう一度お試しください");
    }
    setBusy(false);
  };
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <h2 className="text-base font-bold">{props.title}</h2>
      {props.children}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || props.disabled}>{props.submit}</Button>
    </form>
  );
}

function Field({ label, ...input }: { label: string } & React.ComponentProps<typeof Input>) {
  return (
    <label className="grid gap-1.5 text-sm font-medium">
      {label}
      <Input {...input} />
    </label>
  );
}

const codeProps = { inputMode: "numeric" as const, autoComplete: "one-time-code", placeholder: "6桁の数字" };

export function PasswordStep({ done }: Step) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <StepForm
      title="ログイン"
      submit="ログイン"
      disabled={!email || !password}
      action={async () => {
        const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
        if (error) return SIGN_IN_FAILED;
        await done();
      }}
    >
      <Field label="メールアドレス" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field label="パスワード" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <p className="text-xs text-gray-500">招待された人だけが使えます。</p>
    </StepForm>
  );
}

export function EnrollStep({ done }: Step) {
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string }>();
  const [code, setCode] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    (async () => {
      const { mfa } = getSupabase().auth;
      // A registration left half done would block a new one.
      const { data: factors } = await mfa.listFactors();
      for (const f of factors?.all ?? []) {
        if (f.status !== "verified") await mfa.unenroll({ factorId: f.id });
      }
      if (stale) return;
      const { data, error } = await mfa.enroll({ factorType: "totp", friendlyName: `totp-${Date.now()}` });
      if (stale) return;
      if (error || !data) setFailed(true);
      else setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
    return () => {
      stale = true;
    };
  }, []);

  return (
    <StepForm
      title="認証アプリの登録"
      submit="登録する"
      disabled={!factor || !readCode(code)}
      action={async () => {
        const { error } = await getSupabase().auth.mfa.challengeAndVerify({ factorId: factor!.id, code: readCode(code)! });
        if (error) return CODE_FAILED;
        await done();
      }}
    >
      <p className="text-xs text-gray-600">認証アプリ（Google Authenticator など）で次の QR コードを読み取り、表示された6桁の数字を入力してください。</p>
      {failed && <p role="alert" className="text-xs text-red-600">QR コードを作れませんでした。再読み込みしてください</p>}
      {factor && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
          <img src={factor.qr} alt="認証アプリに登録する QR コード" className="mx-auto h-44 w-44" />
          <details className="text-xs text-gray-500">
            <summary>QR コードを読み取れない場合</summary>
            <code className="break-all">{factor.secret}</code>
          </details>
        </>
      )}
      <Field label="コード" value={code} onChange={(e) => setCode(e.target.value)} {...codeProps} />
    </StepForm>
  );
}

export function TotpStep({ done }: Step) {
  const [code, setCode] = useState("");
  return (
    <StepForm
      title="確認コード"
      submit="確認する"
      disabled={!readCode(code)}
      action={async () => {
        const { mfa } = getSupabase().auth;
        const { data } = await mfa.listFactors();
        // The code may belong to any of the registered apps.
        for (const factor of data?.totp ?? []) {
          const { error } = await mfa.challengeAndVerify({ factorId: factor.id, code: readCode(code)! });
          if (!error) return done();
        }
        return CODE_FAILED;
      }}
    >
      <Field label="認証アプリの6桁の数字" value={code} onChange={(e) => setCode(e.target.value)} {...codeProps} />
    </StepForm>
  );
}

export function ProfileStep({ done, userId }: Step & { userId: string }) {
  const [name, setName] = useState("");
  return (
    <StepForm
      title="表示名"
      submit="保存する"
      disabled={!name.trim()}
      action={async () => {
        const { error } = await getSupabase().from("profiles").insert({ user_id: userId, display_name: name.trim() });
        if (error) return "保存できませんでした";
        await done();
      }}
    >
      <Field label="ほかの参加者に表示する名前" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
    </StepForm>
  );
}

export function AccountStep({ done }: Step) {
  const [name, setName] = useState("");
  const [invitations, setInvitations] = useState<{ id: string; account_name: string }[]>([]);

  useEffect(() => {
    getSupabase().rpc("my_invitations").then(({ data }) => setInvitations(data ?? []));
  }, []);

  return (
    <div className="space-y-4">
      {invitations.map((i) => (
        <StepForm
          key={i.id}
          title={`「${i.account_name}」への招待`}
          submit="参加する"
          action={async () => {
            const { error } = await getSupabase().rpc("accept_invitation", { p_id: i.id });
            if (error) return "参加できませんでした。招待の期限が切れている可能性があります";
            await done();
          }}
        >
          {null}
        </StepForm>
      ))}
      <StepForm
        title="アカウントの作成"
        submit="作成する"
        disabled={!name.trim()}
        action={async () => {
          const { error } = await getSupabase().rpc("create_account", { p_id: crypto.randomUUID(), p_name: name.trim() });
          if (error) return "作成できませんでした";
          await done();
        }}
      >
        <Field label="アカウント名（会社名やチーム名）" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
      </StepForm>
    </div>
  );
}
