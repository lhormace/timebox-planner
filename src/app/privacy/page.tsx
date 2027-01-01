import type { Metadata } from "next";
import Link from "next/link";
import { ReactNode } from "react";
import { OPERATOR } from "@/lib/operator";

export const metadata: Metadata = { title: "個人情報の取り扱い | Timebox Planner" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="border-b border-gray-200 pb-1 text-base font-bold text-gray-900">{title}</h2>
      <div className="space-y-2 text-sm text-gray-700">{children}</div>
    </section>
  );
}

const list = "list-inside list-disc space-y-1";
const MISSING = "（準備中）";

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-6 py-3">
        <h1 className="text-lg font-bold text-gray-900">個人情報の取り扱い</h1>
        <Link href="/" className="text-sm text-indigo-600 hover:underline">← 戻る</Link>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-6 py-8">
        <Section title="運営者と問い合わせ先">
          <p>運営者：{OPERATOR.name || MISSING}</p>
          <p>問い合わせ先：{OPERATOR.contact || MISSING}</p>
        </Section>

        <Section title="登録せずに試す場合">
          <p>
            入力した内容は、お使いのブラウザの中だけに保存し、運営者のサーバーには送りません。氏名やメールアドレスの登録も不要です。
            ただし、ページを表示するときの接続情報（IPアドレスなど）は、配信に使う GitHub が記録することがあります。
          </p>
        </Section>

        <Section title="ログインして使う場合に預かる情報">
          <ul className={list}>
            <li>メールアドレス、表示名</li>
            <li>ログインに必要な情報（パスワードは元に戻せない形に変換した値、認証アプリの登録情報）</li>
            <li>接続の記録（日時、IPアドレス、ブラウザの種類など）</li>
            <li>招待する相手のメールアドレスと、招待の記録</li>
            <li>利用者が入力した業務のデータ（メンバーの氏名、所属、単価、予定と実績、取引先名、金額など）</li>
          </ul>
          <p>メンバーや取引先の担当者など、ほかの人の情報を入力する場合は、入力する方の責任で、必要な説明や同意を得てください。</p>
        </Section>

        <Section title="使う目的">
          <ul className={list}>
            <li>ログインの確認、データの保存、参加者どうしの共有</li>
            <li>ログインのコードと、招待のメールの送信</li>
            <li>不正な利用の防止、不具合の調査、問い合わせへの対応</li>
          </ul>
          <p>広告や、行動を分析する外部のサービスは使っていません。預かった情報を販売することはありません。</p>
        </Section>

        <Section title="利用している外部のサービス">
          <ul className={list}>
            <li><strong>Supabase</strong> — ログインとデータの保存。データベースは日本（東京）に置いています</li>
            <li><strong>Resend</strong> — メールの送信。宛先と送信の記録は、アメリカ合衆国に保存されます</li>
            <li><strong>GitHub Pages</strong> — ページの配信</li>
          </ul>
          <p>いずれも外国の事業者が提供するサービスです。法令に基づく場合を除き、ほかの第三者には提供しません。</p>
        </Section>

        <Section title="見ることができる人">
          <ul className={list}>
            <li>業務のデータは、同じアカウントの参加者が見られます。単価や金額は、所有者と、所有者が許可した人だけが見られます</li>
            <li>運営者は、保守や調査に必要な場合に、サーバーのデータを見ることができます。単価や金額は暗号化して保存していますが、運営者は復号できます</li>
          </ul>
        </Section>

        <Section title="安全のための対策">
          <ul className={list}>
            <li>通信の暗号化、認証アプリによる確認の必須化、アカウントごとの読み書きの制限</li>
            <li>単価と金額の暗号化、保存するファイルの暗号化</li>
          </ul>
          <p>対策をしても、漏えいや消失を完全に防ぐことはできません。機密性の高い情報は入力しないでください。</p>
        </Section>

        <Section title="ブラウザに保存するもの">
          <p>
            ログインの状態、選んだアカウント、登録せずに試した場合のデータを、ブラウザに保存します。
            追跡のための Cookie は使いません。
          </p>
        </Section>

        <Section title="保存する期間と削除">
          <ul className={list}>
            <li>業務のデータは、削除されるか、サービスが終了するまで保存します。所有者は「設定」から、アカウントの業務データをすべて削除できます</li>
            <li>ログインの情報や参加の登録の削除、預かっている情報の開示や訂正は、問い合わせ先へご連絡ください。本人であることを確認して対応します</li>
            <li>メールの送信の記録と接続の記録は、各サービスが定める期間、保存されます</li>
            <li>サービスを終了するときは、預かっているデータを削除します</li>
          </ul>
        </Section>

        <Section title="変更">
          <p>内容を変えるときは、このページを更新します。大きな変更は、アプリの画面でもお知らせします。</p>
          <p className="text-gray-500">作成日：2027年1月1日</p>
        </Section>
      </main>
    </div>
  );
}
