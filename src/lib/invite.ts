const MESSAGES: Record<string, string> = {
  limit: "今日の招待の上限（20件）に達しました",
  mail_failed: "招待は記録しましたが、メールを送れませんでした。送信の設定を確認してください",
  invalid: "メールアドレスを確認してください",
  forbidden: "所有者だけが招待できます",
  signed_out: "ログインし直してください",
};
export const inviteError = (code: string | undefined) =>
  (code && MESSAGES[code]) || "招待できませんでした。招待の機能がサーバーに設定されているか確認してください";

export const ROLE_LABEL = { owner: "所有者", editor: "編集者", viewer: "閲覧者" } as const;
export type Role = keyof typeof ROLE_LABEL;
