import fs from "node:fs";
import vm from "node:vm";
const SRC = process.argv[2] || "public/support-material-bridge.user.js";
const code = fs.readFileSync(SRC, "utf8");

function makeEl(tag) {
  return {
    tagName: tag, id: "", textContent: "", style: { cssText: "" },
    children: [], parentElement: null,
    attrs: {},
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild(c) { c.parentElement = this; this.children.push(c); return c; },
    addEventListener() {}, remove() {},
  };
}
function run({ hostname, hash, owner, gmStore, path = "", xhr, session }) {
  const gm = Object.assign({}, gmStore);
  const byId = new Map();
  const body = makeEl("body");
  const timers = [];
  const html = makeEl("html");
  // 他のブリッジが先に動いている状況を再現する
  if (owner) html.setAttribute("data-smm-bridge-owner", owner);
  const doc = {
    body, documentElement: html, fullscreenElement: null,
    createElement: makeEl,
    getElementById: (id) => byId.get(id) || null,
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {},
  };
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    document: doc,
    location: { hostname, hash, href: `https://${hostname}/${path}${hash}`, search: "" },
    window: { addEventListener() {}, __smm: 1 },
    setTimeout: (f, ms) => { f.__ms = ms; timers.push(f); return timers.length; },
    setInterval: (f) => timers.push(f),
    clearTimeout() {}, alert() {},
    sessionStorage: { getItem: (k) => (session && k in session ? session[k] : null), setItem(k, v) { if (session) session[k] = v; }, removeItem() {} },
    MutationObserver: class { observe() {} },
    URLSearchParams: URLSearchParams,
    GM_getValue: (k, d) => (k in gm ? gm[k] : d !== undefined ? d : ""),
    GM_setValue: (k, v) => { gm[k] = v; }, GM_registerMenuCommand() {},
    GM_xmlhttpRequest(o) {
      if (typeof xhr === "function") o.onload({ status: xhr(o.url), responseText: "" });
      else if (typeof xhr === "number") o.onload({ status: xhr, responseText: "" });
      else if (xhr === "error") o.onerror(new Error("net"));
    },
  };
  sandbox.self = sandbox; sandbox.globalThis = sandbox;
  // appendChild で id を登録できるようにする
  const origAppend = body.appendChild.bind(body);
  body.appendChild = (c) => { if (c.id) byId.set(c.id, c); return origAppend(c); };
  vm.createContext(sandbox);
  let error = null;
  try { vm.runInContext(code, sandbox); for (const f of timers.slice(0, 50)) { if (f.__ms === 15000) continue; try { f(); } catch {} } } catch (e) { error = e; }
  return { error, byId, body, html, gm, timers, sandbox };
}

const out = [];
const HOME = "V000104/V000104L?roomId=F260528XNG-00001";
const check = (n, ok, x = "") => out.push(`${ok ? "PASS" : "**FAIL**"}  ${n}${x ? "  … " + x : ""}`);

// 1) 診断モード：無関係なサイトでも帯が出る／エラーにならない
{
  const r = run({ hostname: "example.com", hash: "#smmtest" });
  check("診断モードが例外を投げない", !r.error, r.error ? String(r.error.message) : "");
  const d = r.byId.get("smm-diag");
  check("診断の帯が作られる", !!d, d ? d.textContent : "作られなかった");
  if (d) {
    // 期待するバージョンは検査対象のファイルから読む（直書きしない）
    const expected = (code.match(/VERSION\s*=\s*"([^"]+)"/) || [])[1];
    check(
      "バージョンが表示される",
      !!expected && d.textContent.indexOf("v" + expected) >= 0,
      `期待=v${expected} / 実際=${d.textContent}`
    );
    check("hostが表示される", /example\.com/.test(d.textContent));
    check("記録対象=いいえ と出る", /記録対象=いいえ/.test(d.textContent));
  }
}
// 2) 通常時：無関係なサイトでは何も作らない
{
  const r = run({ hostname: "example.com", hash: "" });
  check("無関係なサイトでは何も描かない", !r.error && r.byId.size === 0, `要素数=${r.byId.size}`);
}
// 3) brain-program では通常動作（帯が出る）
{
  const r = run({ hostname: "www.brain-program-001.com", hash: "" });
  check("brain-programでは例外を投げない", !r.error, r.error ? String(r.error.message) : "");
  const el = r.byId.get("smm-rec-indicator");
  check("記録用の帯が作られる", !!el, el ? el.textContent : "作られなかった");
  if (el) check("キー未設定の案内が出る", /APIキー未設定/.test(el.textContent), el.textContent);
}
// 4) brain-program + 診断モード：記録対象=はい
{
  const r = run({ hostname: "www.brain-program-001.com", hash: "#smmtest" });
  const d = r.byId.get("smm-diag");
  check("brain-programでは 記録対象=はい と出る", !!d && /記録対象=はい/.test(d.textContent), d ? d.textContent : "帯なし");
}

// 5) 二重起動の防止：他のブリッジが先に動いていたら何もしない
{
  const r = run({ hostname: "www.brain-program-001.com", hash: "", owner: "拡張機能" });
  check(
    "他のブリッジが動いていたら帯を出さない（記録の重複を防ぐ）",
    !r.error && !r.byId.get("smm-rec-indicator"),
    r.error ? String(r.error.message) : `要素数=${r.byId.size}`
  );
}
// 6) 先に動いた側は、次に来た側のために印を残す
{
  const r = run({ hostname: "www.brain-program-001.com", hash: "" });
  check(
    "先に動いた側は印を残す",
    r.html.getAttribute("data-smm-bridge-owner") !== null,
    String(r.html.getAttribute("data-smm-bridge-owner"))
  );
}

// 7) 未送信が残っているときは、件数を帯に出し続ける
{
  const pending = JSON.stringify([
    { path: "/api/study/finish", data: {}, at: Date.now(), tries: 1 },
    { path: "/api/study/finish", data: {}, at: Date.now(), tries: 1 },
  ]);
  const r = run({
    hostname: "www.brain-program-001.com",
    hash: "",
    gmStore: { "smm-api-key": "k", "smm-pending": pending },
  });
  const el = r.byId.get("smm-rec-indicator");
  check(
    "未送信があれば件数を出し続ける（静かに失われないように）",
    !!el && /未送信 2件/.test(el.textContent),
    el ? el.textContent : "帯なし"
  );
}

// 8) 未送信が無く、確認が通れば「記録できます」
{
  const r = run({
    hostname: "www.brain-program-001.com",
    hash: "",
    path: "V030501",
    gmStore: { "smm-api-key": "k" },
    xhr: 200,
  });
  await new Promise((res) => setTimeout(res, 20));
  for (const f of r.timers.slice(0, 50)) { if (f.__ms === 15000) continue; try { f(); } catch {} }
  const el = r.byId.get("smm-rec-indicator");
  check(
    "問題の画面で確認が通れば記録できますと出る",
    !!el && el.textContent === "📡 記録できます",
    el ? el.textContent : "帯なし"
  );
}

// 9) 学習専用モード：ONなら許可サイト以外を塞ぐ
{
  const r = run({
    hostname: "www.youtube.com",
    hash: "",
    gmStore: { "smm-kiosk": "1" },
  });
  const blocked = !!r.byId.get("smm-blocked");
  check(
    "学習専用ONなら他サイトを塞ぐ",
    !r.error && blocked,
    r.error ? String(r.error.message) : blocked ? "" : "塞いでいない"
  );
}

// 10) 学習専用ONでも brain-program は今まで通り動く
{
  const r = run({
    hostname: "www.brain-program-001.com",
    hash: "",
    gmStore: { "smm-kiosk": "1", "smm-api-key": "k" },
  });
  check(
    "学習専用ONでも brain-program は通して記録する",
    !r.byId.get("smm-blocked") && !!r.byId.get("smm-rec-indicator"),
    r.byId.get("smm-blocked") ? "塞いでしまっている" : ""
  );
}

// 11) 支援アプリ自身も通す（職員が /study を見られるように）
{
  const r = run({
    hostname: "support-material-manager.vercel.app",
    hash: "",
    gmStore: { "smm-kiosk": "1" },
  });
  check("学習専用ONでも支援アプリは通す", !r.byId.get("smm-blocked"));
}

// 12) 既定はOFF。勝手に塞がない
{
  const r = run({ hostname: "www.youtube.com", hash: "" });
  check(
    "既定（OFF）では何も塞がない",
    !r.byId.get("smm-blocked") && r.byId.size === 0,
    `要素数=${r.byId.size}`
  );
}

// 13) ホーム画面：キー未設定なら、確認カードで職員に知らせる
{
  const r = run({ hostname: "www.brain-program-001.com", hash: "", path: HOME });
  const c = r.byId.get("smm-home-card");
  check("ホーム画面で確認カードが出る", !!c);
  if (c) check("キー未設定なら案内が出る", /せっていが ありません/.test(c.__t.textContent), c.__t.textContent);
}
const tick = () => new Promise((res) => setTimeout(res, 20));
const homeCard = async (opts) => {
  const r = run({ hostname: "www.brain-program-001.com", hash: "", path: HOME, gmStore: { "smm-api-key": "k" }, ...opts });
  await tick();
  for (const f of r.timers.slice(0, 50)) { if (f.__ms === 15000) continue; try { f(); } catch {} }
  return r.byId.get("smm-home-card");
};
// 14) サーバーの確認が通れば「記録できます」
{
  const c = await homeCard({ xhr: 200 });
  check("確認OKなら「記録できます」と出る", !!c && /記録できます/.test(c.__d.textContent) && /いまから 記録を おこないます/.test(c.__t.textContent), c ? c.__t.textContent + " / " + c.__d.textContent : "カードなし");
}
// 15) 通らないとき：理由を出す
{
  const c1 = await homeCard({ xhr: 401 });
  check("鍵が違うと理由が出る", !!c1 && /記録できません/.test(c1.__t.textContent) && /APIキーが違います/.test(c1.__d.textContent), c1 ? c1.__d.textContent : "カードなし");
  const c2 = await homeCard({ xhr: "error" });
  check("通信できないと理由が出る", !!c2 && /通信できません/.test(c2.__d.textContent), c2 ? c2.__d.textContent : "カードなし");
  const c3 = await homeCard({ xhr: 500 });
  check("サーバー不調だと理由が出る", !!c3 && /サーバーの不調/.test(c3.__d.textContent), c3 ? c3.__d.textContent : "カードなし");
}
// 16) 確認OKでも未送信が残っていれば、緑にしない
{
  const pending = JSON.stringify([{ path: "/api/study/finish", data: {}, at: Date.now(), tries: 1 }]);
  // 確認（ping）は通るが、溜まっている記録の再送は通らない状況
  const c = await homeCard({ xhr: (u) => (/ping/.test(u) ? 200 : 500), gmStore: { "smm-api-key": "k", "smm-pending": pending } });
  check("未送信が残っていれば記録できますと言わない", !!c && !/記録できます/.test(c.__d.textContent) && /未送信 1件/.test(c.__d.textContent), c ? c.__d.textContent : "カードなし");
}
// 17) 問題・結果の画面ではカードを出さない（学習の邪魔をしない）
{
  const r1 = run({ hostname: "www.brain-program-001.com", hash: "", path: "V030501", gmStore: { "smm-api-key": "k" } });
  check("問題の画面ではカードを出さない", !r1.byId.get("smm-home-card"));
  const r2 = run({ hostname: "www.brain-program-001.com", hash: "", path: "V030002M", gmStore: { "smm-api-key": "k" } });
  check("結果の画面ではカードを出さない", !r2.byId.get("smm-home-card"));
}
// 18) 四隅を覆わず、触れない
{
  const c = await homeCard({ xhr: 200 });
  check("カードは触れず、四隅にかからない", !!c && /pointer-events:none/.test(c.style.cssText) && /left:50%/.test(c.style.cssText) && /top:34px/.test(c.style.cssText));
}
// 19) 「出した」印は、実際に出すまで付けない（ログイン画面で見送って印だけ残る不具合）
{
  const session = {};
  const r = run({ hostname: "www.brain-program-001.com", hash: "", gmStore: { "smm-api-key": "k" }, session });
  check("ポップアップが出ない場合は印を付けない", !r.byId.get("smm-start-popup") ? !session["smm-start-popup-shown"] : true);
}

// 20) 大きなカードはログイン後の最初の画面だけ。移動・ログインの画面は小さな帯だけ
{
  const boot = async (path, opts = {}) => {
    const r = run({ hostname: "www.brain-program-001.com", hash: "", path, gmStore: { "smm-api-key": "k" }, xhr: 200, ...opts });
    await tick();
    for (const f of r.timers.slice(0, 50)) { if (f.__ms === 15000) continue; try { f(); } catch {} }
    const el = r.byId.get("smm-rec-indicator");
    return {
      pill: el && el.style.display !== "none" ? el.textContent : "",
      card: !!r.byId.get("smm-home-card"),
    };
  };
  const first = await boot(HOME);
  check("V000104では大きなカードを出す", first.card && /記録できます/.test(first.pill), first.pill);
  const navi = await boot("V000101/V000101L?roomId=x");
  check("生徒の移動・ログインの画面は小さく「記録できます」", !navi.card && /記録できます v/.test(navi.pill), navi.pill);
  const bad = await boot("V000101/V000101L", { xhr: 401 });
  check("確認が通らなければ「記録できます」と出さない", /記録できません/.test(bad.pill), bad.pill);
  const solving = await boot("V030501");
  check("問題の画面では小さく「記録できます」だけ", !solving.card && solving.pill === "📡 記録できます", solving.pill);
  const reading = await boot("V040101");
  check("番号の形が違う文章問題でも小さく出す", !reading.card && reading.pill === "📡 記録できます", reading.pill);
}

console.log(out.join("\n"));
console.log(out.some((x) => x.includes("FAIL")) ? "\n=== 失敗あり ===" : "\n=== すべて成功 ===");
