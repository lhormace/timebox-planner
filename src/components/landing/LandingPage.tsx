import Link from "next/link";
import css from "./landing.module.css";
import { TrialButton } from "./TrialButton";

const C = { ink: "#16182b", indigo: "#4338ca", coral: "#ee6a4d", amber: "#f2b33d", teal: "#14877a", paper: "#fffdf8" };

// A week of time boxes, stacked like building blocks.
function HeroArt() {
  const blocks: [number, number, number, number, string][] = [
    [40, 250, 80, 110, C.indigo], [130, 300, 80, 60, C.amber], [130, 190, 80, 100, C.coral],
    [220, 230, 80, 130, C.teal], [310, 310, 80, 50, C.indigo], [310, 220, 80, 80, C.amber],
    [310, 140, 80, 70, C.teal], [400, 270, 80, 90, C.coral], [40, 180, 80, 60, C.amber],
  ];
  return (
    <svg className={css.art} viewBox="0 0 520 420" role="img" aria-label="1週間の時間の箱を積み上げた絵">
      <circle className={css.float} cx="405" cy="95" r="62" fill={C.amber} />
      <path d="M40 120 A70 70 0 0 1 180 120 Z" fill={C.coral} className={css.float} />
      <g stroke={C.ink} strokeWidth="1.5" opacity="0.25">
        {[40, 130, 220, 310, 400, 490].map((x) => <line key={x} x1={x - 5} y1="60" x2={x - 5} y2="370" />)}
      </g>
      {blocks.map(([x, y, w, h, fill], i) => (
        <g key={i} className={css.drop} style={{ animationDelay: `${i * 0.08}s` }}>
          <rect x={x + 6} y={y + 6} width={w - 10} height={h - 10} fill={C.ink} />
          <rect x={x} y={y} width={w - 10} height={h - 10} fill={fill} stroke={C.ink} strokeWidth="2" />
        </g>
      ))}
      <line x1="20" y1="362" x2="510" y2="362" stroke={C.ink} strokeWidth="4" />
      <path d="M50 398 C140 370 230 420 320 392 S450 380 500 396" fill="none" stroke={C.indigo} strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" />
    </svg>
  );
}

const features = [
  {
    title: "置くだけで計画", accent: C.indigo,
    text: "タスクを人と日付のマスに置くと、誰がいつ何時間使うかが一目で分かります。詰め込みすぎは赤く知らせます。",
    art: [<rect key="a" x="8" y="20" width="70" height="56" fill={C.indigo} />, <rect key="b" x="86" y="44" width="70" height="32" fill={C.amber} />, <rect key="c" x="164" y="8" width="70" height="68" fill={C.coral} />, <path key="d" d="M0 80H244" stroke={C.ink} strokeWidth="3" />],
  },
  {
    title: "ずれに早く気づく", accent: C.coral,
    text: "実績と進み具合を入れると、完了の見込みと利益率を計算します。期限に間に合わないタスクを知らせます。",
    art: [<path key="a" d="M6 78 L70 62 L130 50 L236 14" fill="none" stroke={C.ink} strokeWidth="3" strokeDasharray="6 6" />, <path key="b" d="M6 78 L70 70 L130 66 L236 40" fill="none" stroke={C.coral} strokeWidth="6" />, <circle key="c" cx="236" cy="40" r="8" fill={C.coral} />],
  },
  {
    title: "順番と山場が見える", accent: C.amber,
    text: "前後関係を引くと、ガントチャートと、遅れると全体が遅れる経路（クリティカルパス）を表示します。",
    art: [<rect key="a" x="8" y="10" width="86" height="20" fill={C.coral} />, <rect key="b" x="94" y="38" width="80" height="20" fill={C.coral} />, <rect key="c" x="174" y="66" width="62" height="20" fill={C.coral} />, <rect key="d" x="40" y="66" width="70" height="20" fill={C.amber} />],
  },
  {
    title: "発注から受入まで", accent: C.teal,
    text: "協力会社への発注、納品、受け入れ試験、不具合、検収を、社内の作業と同じ日程で追えます。",
    art: [<circle key="a" cx="32" cy="48" r="22" fill={C.teal} />, <rect key="b" x="98" y="26" width="44" height="44" fill={C.amber} />, <path key="c" d="M196 72 L222 24 L240 72Z" fill={C.indigo} />, <path key="d" d="M58 48H94M146 48H192" stroke={C.ink} strokeWidth="3" />],
  },
  {
    title: "チームで同じ画面", accent: C.indigo,
    text: "招待した人と同じ計画を見ます。ほかの人の変更はすぐに反映し、同じ所を直したときは選んで残せます。",
    art: [<circle key="a" cx="96" cy="48" r="36" fill={C.indigo} />, <circle key="b" cx="136" cy="48" r="36" fill={C.coral} opacity="0.85" />, <circle key="c" cx="176" cy="48" r="20" fill={C.amber} />],
  },
  {
    title: "Excel で持ち出せる", accent: C.coral,
    text: "予定、実績、原価、発注の状況を Excel に出力します。金額を含めない出力も選べます。",
    art: [<rect key="a" x="60" y="8" width="120" height="80" fill={C.paper} stroke={C.ink} strokeWidth="3" />, <path key="b" d="M60 34H180M60 60H180M100 8V88M140 8V88" stroke={C.ink} strokeWidth="2" />, <rect key="c" x="101" y="35" width="38" height="24" fill={C.teal} />],
  },
];

export function LandingPage() {
  return (
    <div className={css.page}>
      <header className={`${css.wrap} ${css.header}`}>
        <span className={css.brand}>
          <span className={css.mark} aria-hidden="true"><i /><i /><i /><i /></span>
          Timebox Planner
          <span className={css.beta}>ベータ版</span>
        </span>
        <Link href="/login" className={`${css.button} ${css.ghost} ${css.small}`}>ログイン</Link>
      </header>

      <main>
        <section className={`${css.wrap} ${css.hero}`}>
          <div>
            <p className={css.eyebrow}>プロジェクトマネジメントツール</p>
            <h1 className={`${css.serif} ${css.title}`}>時間を、<br />積み木のように<br /><mark>組み立てる。</mark></h1>
            <p className={css.lead}>
              「いつ終わるのか」「誰の手が空いているのか」「利益は残るのか」。
              Timebox Planner は、チームの時間を箱にして並べ、その答えを一枚の画面で見せます。
            </p>
            <div className={css.actions}>
              <TrialButton className={css.button} />
              <Link href="/login" className={`${css.button} ${css.ghost}`}>ログイン</Link>
              <a href="#start" className={`${css.button} ${css.ghost}`}>利用開始の流れ</a>
            </div>
            <p className={css.note}>
              お試しは登録も個人情報の入力もいりません。ベータ版につき無料です。アカウントの利用は招待制です。
              <a href="#beta">サービスは予告なく終了することがあります。</a>
            </p>
          </div>
          <HeroArt />
        </section>

        <section className={css.band}>
          <div className={css.wrap}>
            <h2 className={`${css.serif} ${css.heading}`}>目的は、「間に合わない」に<br />早く気づくことです。</h2>
            <p>表計算の一覧では、無理な計画も、静かな遅れも、見えにくいままです。</p>
            <div className={css.pains}>
              <p className={css.pain}><b>予定が詰まりすぎる</b>一人に仕事が重なっていることに、当日まで気づけない。</p>
              <p className={css.pain}><b>遅れが後で分かる</b>実績が別の場所にあり、見込みを計算し直していない。</p>
              <p className={css.pain}><b>利益が読めない</b>工数と外注費が分かれていて、終わるまで採算が分からない。</p>
            </div>
          </div>
        </section>

        <section className={`${css.wrap} ${css.section}`}>
          <h2 className={`${css.serif} ${css.heading}`}>使うと、こう変わります。</h2>
          <div className={css.grid}>
            {features.map((f) => (
              <article key={f.title} className={css.card} style={{ "--accent": f.accent } as React.CSSProperties}>
                <svg viewBox="0 0 244 96" aria-hidden="true">{f.art}</svg>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className={`${css.wrap} ${css.section}`}>
          <h2 className={`${css.serif} ${css.heading}`}>まずは、一人で触ってみる。</h2>
          <p>メールアドレスを登録する前に、画面と操作を確かめられます。</p>
          <div className={css.pains}>
            <p className={css.pain}><b>登録はいりません</b>ボタンを押すと、見本のメンバーとプロジェクトが入った画面がすぐに開きます。</p>
            <p className={css.pain}><b>データは手元だけ</b>入力した内容はこのブラウザに保存し、サーバーに送りません。「設定」からファイルに保存できます。</p>
            <p className={css.pain}><b>共有はできません</b>ほかの人との共有や招待は、ログインして使う機能です。</p>
          </div>
        </section>

        <section id="start" className={`${css.wrap} ${css.section}`}>
          <h2 className={`${css.serif} ${css.heading}`}>サインアップは、招待から4歩。</h2>
          <p>パスワードを決めなくても始められます。</p>
          <ol className={css.steps}>
            <li><h3><b>招待を受け取る</b></h3><p>アカウントの管理者にメールアドレスを伝えると、招待のメールが届きます。</p></li>
            <li><h3><b>メールのコードでログイン</b></h3><p>ログイン画面の「メールでコードを受け取る」を選び、届いた数字を入力します。</p></li>
            <li><h3><b>認証アプリを登録</b></h3><p>表示される QR コードを、スマートフォンの認証アプリで読み取ります。</p></li>
            <li><h3><b>参加する</b></h3><p>表示名を入れて招待を承認すると、チームの画面が開きます。</p></li>
          </ol>
        </section>

        <section className={css.safe}>
          <div className={css.wrap}>
            <h2 className={`${css.serif} ${css.heading}`}>大切な数字を守ります。</h2>
            <ul>
              <li>全員に、認証アプリによる二段階の確認が必要です。</li>
              <li>単価、予算、受注や発注の金額は、暗号化して保存します。</li>
              <li>権限は、所有者・編集者・閲覧者の3種類。金額を見せる人は個別に決められます。</li>
              <li>操作がない状態が続くと、自動でログアウトします。</li>
            </ul>
          </div>
        </section>

        <section id="beta" className={`${css.wrap} ${css.section}`}>
          <div className={css.notice}>
            <h2 className={`${css.serif} ${css.heading}`}>ご利用の前に</h2>
            <ul>
              <li><b>ベータ版として公開しています。</b>料金は無料です。</li>
              <li><b>サービスは、予告なく終了することがあります。</b>機能の変更や停止も、予告なく行う場合があります。</li>
              <li>終了や不具合で、保存したデータが失われる可能性があります。「設定」の「保存」で、定期的に手元のファイルに残してください。</li>
              <li>失われては困る情報や、機密性の高い情報は入力しないでください。</li>
            </ul>
          </div>
        </section>

        <section className={`${css.wrap} ${css.closing}`}>
          <h2 className={`${css.serif} ${css.heading}`}>次の一週間を、組み立ててみる。</h2>
          <div className={css.actions} style={{ justifyContent: "center" }}>
            <TrialButton className={css.button} />
            <Link href="/login" className={`${css.button} ${css.ghost}`}>ログインしてはじめる</Link>
          </div>
        </section>
      </main>

      <footer className={`${css.wrap} ${css.footer}`}>
        <span>Timebox Planner</span>
        <Link href="/help">ヘルプ</Link>
        <Link href="/privacy">個人情報の取り扱い</Link>
      </footer>
    </div>
  );
}
