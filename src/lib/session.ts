export type Phase =
  | "loading"
  | "signedOut"
  | "needsEnroll" // no authenticator app yet
  | "needsTotp"
  | "needsProfile"
  | "needsAccount"
  | "ready";

export function getPhase(state: {
  signedIn: boolean;
  level?: string | null; // "aal1" until the authenticator code is entered
  nextLevel?: string | null;
  hasProfile?: boolean;
  accountCount?: number;
}): Phase {
  if (!state.signedIn) return "signedOut";
  if (state.level !== "aal2") return state.nextLevel === "aal2" ? "needsTotp" : "needsEnroll";
  if (!state.hasProfile) return "needsProfile";
  return state.accountCount ? "ready" : "needsAccount";
}

// One message for every failed sign-in, so nothing tells which part was wrong.
export const SIGN_IN_FAILED = "メールアドレス、またはパスワードが正しくありません";
export const CODE_FAILED = "コードが正しくありません。認証アプリの新しいコードを入力してください";

// "１２３ ４５６" → "123456"; undefined unless it is six digits.
export function readCode(text: string): string | undefined {
  const code = text.normalize("NFKC").replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? code : undefined;
}
