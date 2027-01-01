# Timebox Planner

メンバー×日付のグリッドにタスクを配置して、工数を計画するツールです。
1日8時間の稼働時間にタスクを割り当てることで、「いつ仕事が終わるか」を確認できます。

**公開サイト：** https://lhormace.github.io/timebox-planner/

## 主な機能

- タイムラインへのタスク配置（クリックで追加、ドラッグで延伸、1日8時間超は赤で強調）
- 1日〜1年の表示期間切り替え、営業日のみの表示、日本の祝日と休業曜日の設定
- プロジェクト、タスク、メンバー、チームの管理
- 予定と実績の時間管理、期限超過の強調表示
- ステータス（未着手、処理中、完了）の切り替え
- タスクの一覧と検索、週単位の実績入力、アプリ内のお知らせ
- タスクの前後関係、ガントチャート、クリティカルパス、工程とマイルストーン
- 受注と発注、納品と受け入れ試験、契約の変更、案件の採算
- 人ごとの勤務時間、割合、休み
- 実績と進捗率の入力、消化率と完了見込み、担当者の引き継ぎ
- 当初計画の保存と比較、週ごとの推移
- プロジェクトごとの配置・実績・見込み原価と、見込み原価による利益率
- Excel出力（概要・タスク一覧・メンバー別工数）
- データのJSONファイルへの保存と読み込み（ファイルはパスワードで暗号化する）

操作方法は、アプリ内の「使い方」ページ（[`src/app/help/page.tsx`](src/app/help/page.tsx)）を参照してください。

## データの保存

- **登録せずに使う場合：** ブラウザの localStorage に保存し、サーバーには送信しません。
- **ログインして使う場合：** Supabase に保存し、参加者と共有します。単価と金額は暗号化します。

ログインは、接続先の環境変数を設定したビルドだけで使えます。

| 環境変数 | 内容 |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase の Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 公開用の鍵（秘密の鍵は使わない） |

データベースは `supabase/migrations/` を番号順に実行して作ります。

## 開発

公開時と同じ Node.js 20 / npm 10 を使います。

```bash
npm ci
npm run dev
```

http://localhost:3000 を開きます。

変更後は、次で確認します。

```bash
npm test               # テスト
npm run test:watch     # 変更に追従してテスト
npm run test:coverage  # 網羅率つき（coverage/index.html）
npm run check          # lint、型チェック、網羅率つきテストを一括
npm run build
```

テストは `src/` 内の `*.test.ts(x)` です。画面部品のテストは先頭に `// @vitest-environment happy-dom` を書きます。
push と PR では GitHub Actions が `npm run check` を実行し、失敗すると公開しません。

`npm run build` は、静的ファイルを `out/` に出力し、各ページに通信先を制限する設定（CSP）を付けます（`scripts/csp.mjs`）。

### 依存パッケージを更新するとき

新しい版のnpmで作ったロックファイルは、公開時の `npm ci` が失敗することがあります。
更新後は、npm 10でロックファイルを作り直してください。

```bash
npx -p node@20 -p npm@10 -c 'npm install --package-lock-only'
```

## 公開

`main` ブランチにpushすると、GitHub Actions（[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)）が
ビルドしてGitHub Pagesに公開します。**pushした内容はそのまま公開される**ため、作業はブランチで行ってください。

本番ビルドでは、パスの先頭に `/timebox-planner` が付きます（[`next.config.ts`](next.config.ts)）。

## 構成

Next.js（静的エクスポート）、React、TypeScript、Zustand、Tailwind CSS

| 場所 | 内容 |
| --- | --- |
| `src/app/` | 画面（メインと使い方） |
| `src/components/` | タイムライン、各種ダイアログ、UI部品 |
| `src/store/` | 状態管理とlocalStorageへの保存 |
| `src/lib/` | 日付・祝日、原価計算、Excel出力などの処理 |
| `src/types/` | 型定義 |

## データの互換性

データの形に触れる変更の前に、[DATA_COMPATIBILITY.md](DATA_COMPATIBILITY.md) を確認してください。
