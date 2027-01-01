// Invites someone to an account. One file without imports, so that it can be
// pasted into the dashboard's editor.
//
// Secrets to set: RESEND_API_KEY, APP_URL (where the app is opened).

type Env = (name: string) => string | undefined;

const FROM = "Timebox Planner <invite@notify.lhormace.com>";
const ROLE_LABEL: Record<string, string> = { editor: "編集者", viewer: "閲覧者" };

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// New projects give a dictionary of keys, older ones a single key.
const key = (env: Env, many: string, one: string) => {
  const all = env(many);
  return all ? (JSON.parse(all) as Record<string, string>).default : env(one)!;
};

// Only for a token that the auth server has already accepted.
function assurance(token: string): string | undefined {
  try {
    return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal;
  } catch {
    return undefined;
  }
}

export async function handle(req: Request, env: Env, send: typeof fetch): Promise<Response> {
  const app = env("APP_URL")?.replace(/\/+$/, "");
  const origin = req.headers.get("origin") ?? "";
  const allowed = !!app && origin === new URL(app).origin;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(allowed && {
      "access-control-allow-origin": origin,
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "POST, OPTIONS",
    }),
  };
  const reply = (status: number, error?: string) =>
    new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers });

  if (!allowed) return reply(403, "forbidden");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "invalid");

  const url = env("SUPABASE_URL")!;
  const publishable = key(env, "SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secret = key(env, "SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  // A legacy key is a token and has to be sent as one too.
  const admin = {
    apikey: secret,
    "content-type": "application/json",
    ...(secret.startsWith("eyJ") && { authorization: `Bearer ${secret}` }),
  };

  const token = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
  const asUser = { apikey: publishable, authorization: `Bearer ${token}` };
  const who = await send(`${url}/auth/v1/user`, { headers: asUser });
  if (!who.ok) return reply(401, "signed_out");
  const user = (await who.json()) as { id: string };
  if (assurance(token) !== "aal2") return reply(403, "forbidden");

  let body: { accountId?: unknown; email?: unknown; role?: unknown; canViewCost?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, "invalid");
  }
  const { accountId, role } = body;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (
    typeof accountId !== "string" || !/^[0-9a-f-]{36}$/i.test(accountId) ||
    email.length > 254 || !/^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/.test(email) ||
    (role !== "editor" && role !== "viewer")
  ) return reply(400, "invalid");

  // Asked as the person themself, so the database's own rules decide.
  const own = await send(
    `${url}/rest/v1/account_users?account_id=eq.${accountId}&user_id=eq.${user.id}&role=eq.owner&select=role`,
    { headers: asUser }
  );
  if (!own.ok || ((await own.json()) as unknown[]).length === 0) return reply(403, "forbidden");

  const recorded = await send(`${url}/rest/v1/rpc/create_invitation`, {
    method: "POST",
    headers: admin,
    body: JSON.stringify({
      p_account: accountId, p_inviter: user.id, p_email: email, p_role: role,
      p_can_view_cost: body.canViewCost === true,
    }),
  });
  if (!recorded.ok) {
    const text = await recorded.text();
    if (text.includes("invite_limit")) return reply(429, "limit");
    console.error("create_invitation", recorded.status);
    return reply(500, "failed");
  }
  const account = (await recorded.json()) as string;

  // Made if new. An address that already has a user answers the same to the caller.
  const made = await send(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: admin,
    body: JSON.stringify({ email, email_confirm: true }),
  });
  if (!made.ok && made.status !== 422) {
    console.error("create user", made.status);
    return reply(500, "failed");
  }

  const mail = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env("RESEND_API_KEY")}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: FROM,
      to: [email],
      subject: `「${account}」への招待（Timebox Planner）`.replace(/[\r\n]+/g, " "),
      html: `<p>「${escapeHtml(account)}」に、${ROLE_LABEL[role]}として招待されました。</p>
<p><a href="${escapeHtml(app)}/login">${escapeHtml(app)}/login</a> を開き、「メールでコードを受け取る」からこのメールアドレスでログインしてください。</p>
<p>認証アプリを登録したあと、招待を承認すると参加できます。招待の期限は7日です。</p>
<p>心当たりがない場合は、このメールを破棄してください。</p>`,
    }),
  });
  if (!mail.ok) {
    console.error("send mail", mail.status);
    return reply(502, "mail_failed");
  }
  return reply(200);
}

declare const Deno: { env: { get: Env }; serve: (handler: (req: Request) => Promise<Response>) => void } | undefined;
if (typeof Deno !== "undefined") Deno.serve((req) => handle(req, (name) => Deno.env.get(name), fetch));
