// 「送れないときに作業を止める」仕組みを、実際にスクリプトを動かして確かめる。
//
//   node scripts/test-send-gate.mjs [検査するファイル]
//
// 確かめること:
//   ・普通に送れているあいだは、画面を止めない
//   ・通信が一瞬乱れただけでは止めない／60秒以上続いたら止める
//   ・止めた画面は、送れた時点で自動で消える
//   ・サーバーに「内容が不正」と断られたら、捨てずに止める（職員の解除が要る）
//   ・職員の2秒長押しで解除でき、そのあとしばらく止めない
//   ・問題・結果の画面なのに生徒の番号が読めないとき、止める
//   ・APIキーが未設定でも、記録を捨てずに貯める
//   ・画面の四隅は覆わない（brain-program の強制終了が四隅の操作のため）
//
// 時計を作り物に差し替えて、20秒・2秒といった時間を一瞬で進める。

import fs from "node:fs";
import vm from "node:vm";

const SRC = process.argv[2] || "public/support-material-bridge.user.js";
const code = fs.readFileSync(SRC, "utf8");

function run({ mode = "ok", key = "k", href } = {}) {
  let now = 1_700_000_000_000;
  class FakeDate extends Date {
    constructor(...a) {
      if (a.length) super(...a);
      else super(now);
    }
    static now() {
      return now;
    }
  }

  const byId = new Map();
  function makeEl(tag) {
    const el = {
      tagName: tag, id: "", textContent: "", style: { cssText: "" },
      children: [], parentElement: null, attrs: {}, listeners: {},
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(c) {
        if (c.parentElement && c.parentElement.children) {
          const i = c.parentElement.children.indexOf(c);
          if (i >= 0) c.parentElement.children.splice(i, 1);
        }
        c.parentElement = this;
        this.children.push(c);
        if (c.id) byId.set(c.id, c);
        return c;
      },
      addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); },
      remove() {
        if (this.parentElement) {
          const i = this.parentElement.children.indexOf(this);
          if (i >= 0) this.parentElement.children.splice(i, 1);
        }
        this.parentElement = null;
        if (this.id) byId.delete(this.id);
      },
    };
    return el;
  }

  // 画面の状態
  const page = { score: null, name: "テスト太郎", title: "算数", cumulative: 500 };
  const labels = () => {
    if (page.score === null) return [];
    const mk = (t) => ({ ...makeEl("label"), textContent: t });
    return [
      mk(page.name + "さん"), mk(page.score + "ポイント"), mk("平均点 50"),
      mk("最高点 80"), mk("累計"), mk(String(page.cumulative)), mk("10 月 20 日"),
    ];
  };

  const body = makeEl("body");
  const html = makeEl("html");
  Object.defineProperty(body, "innerText", {
    get: () => labels().map((l) => l.textContent).join(" "),
  });

  // 通信の状態: ok / down（つながらない）/ 400（内容不正と断られる）/ 500（サーバー不調）
  const net = { mode, attempts: 0, bodies: [] };
  const gm = { "smm-api-key": key };

  const timeouts = [];
  const intervals = [];
  const mutates = [];

  const loc = {
    hostname: "www.brain-program-001.com", hash: "",
    href: href ?? "https://x/V030004E?studentId=10000534&roomId=1",
    search: "",
  };
  const setUrl = (u) => {
    loc.href = u;
    loc.search = u.includes("?") ? "?" + u.split("?")[1] : "";
  };
  setUrl(loc.href);

  const docListeners = {};
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    Date: FakeDate,
    document: {
      body, documentElement: html, fullscreenElement: null, head: makeEl("head"),
      createElement: makeEl,
      getElementById: (id) => byId.get(id) || null,
      querySelector: () => null,
      querySelectorAll: (sel) => (sel === "label" ? labels() : []),
      addEventListener(ev, fn) { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    },
    location: loc,
    window: { addEventListener() {}, stop() {} },
    setTimeout: (f, ms = 0) => { const t = { f, at: now + ms }; timeouts.push(t); return t; },
    clearTimeout: (t) => { const i = timeouts.indexOf(t); if (i >= 0) timeouts.splice(i, 1); },
    setInterval: (f) => { intervals.push(f); return intervals.length; },
    alert() {},
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    MutationObserver: class { constructor(cb) { mutates.push(cb); } observe() {} },
    URLSearchParams,
    GM_getValue: (k, d) => (k in gm ? gm[k] : d !== undefined ? d : ""),
    GM_setValue: (k, v) => { gm[k] = v; },
    GM_registerMenuCommand() {},
    GM_xmlhttpRequest: (o) => {
      const ping = /\/ping$/.test(o.url); // 記録できるかの確認は、送信回数に数えない
      if (!ping) net.attempts += 1;
      if (net.mode === "down") return o.onerror && o.onerror({});
      if (net.mode === "ok" && !ping) net.bodies.push({ url: o.url, data: JSON.parse(o.data) });
      const status = net.mode === "ok" ? 200 : Number(net.mode);
      return o.onload && o.onload({ status, responseText: "{}" });
    },
  };
  sandbox.self = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  const runDue = () => {
    for (let k = 0; k < 20; k++) {
      const due = timeouts.filter((t) => t.at <= now);
      if (!due.length) break;
      due.forEach((t) => {
        const i = timeouts.indexOf(t);
        if (i >= 0) timeouts.splice(i, 1);
        try { t.f(); } catch { /* 検査対象の例外は別の検査で見る */ }
      });
    }
  };
  /** 時計を ms 進める（700ms ごとの監視を回しながら） */
  const advance = async (ms) => {
    const end = now + ms;
    while (now < end) {
      now = Math.min(end, now + 700);
      intervals.forEach((f) => { try { f(); } catch {} });
      // 予約済みの処理を先に流してから「画面が動いた」ことにする。
      // 逆にすると、予約が実行される前に毎回取り消されて、検知が一度も走らない
      runDue();
      mutates.forEach((f) => { try { f(); } catch {} });
      // Promise（通信の応答）を流す
      for (let i = 0; i < 5; i++) await Promise.resolve();
      await new Promise((r) => setImmediate(r));
    }
  };

  const gate = () => byId.get("smm-gate") || null;
  /** 画面のどこか（サイトのボタンなど）を押す */
  const tap = () => (docListeners.pointerdown || []).forEach((f) => f({ target: null }));
  return { page, net, gm, setUrl, advance, gate, byId, tap, now: () => now };
}

const out = [];
const check = (name, ok, detail = "") =>
  out.push(`${ok ? "PASS" : "**FAIL**"}  ${name}${detail ? "  … " + detail : ""}`);

// 1) 普通に送れているあいだは止めない
{
  const t = run();
  await t.advance(1500);
  t.page.score = 100;
  await t.advance(60_000);
  const sentFinish = t.net.bodies.filter((b) => /finish/.test(b.url)).length;
  check("普通に送れているあいだは止めない", !t.gate() && sentFinish === 1,
    `finish=${sentFinish}件 / gate=${t.gate() ? "出ている" : "なし"}`);
}

// 2) 通信が一瞬乱れただけ（8秒）では止めない。直れば記録は届く
{
  const t = run();
  await t.advance(1500);
  t.net.mode = "down";
  t.page.score = 100;
  await t.advance(8_000);
  t.net.mode = "ok";
  await t.advance(30_000);
  const sentFinish = t.net.bodies.filter((b) => /finish/.test(b.url)).length;
  check("通信が8秒だけ切れても止めず、直れば届く", !t.gate() && sentFinish === 1,
    `finish=${sentFinish}件 / gate=${t.gate() ? "出ている" : "なし"}`);
}

// 3) 通信が60秒以上切れたら止める。つながれば自動で消え、記録も届く
{
  const t = run();
  await t.advance(1500);
  t.net.mode = "down";
  t.page.score = 100;
  await t.advance(45_000);
  check("切れて45秒ではまだ止めない", !t.gate());
  await t.advance(30_000);
  const g = t.gate();
  check("切れて75秒たったら止める", !!g, g ? g.__msg.textContent : "出ていない");
  const css = g ? g.style.cssText : "";
  check("止めた画面は全面を覆う（上下左右0）", /top:0;left:0;right:0;bottom:0/.test(css));
  const clip = css.match(/clip-path:(polygon\([^;]*\))/);
  check("四隅を覆わない（十字に切り抜き）", !!clip && clip[1].split(",").length === 12,
    clip ? `${clip[1].split(",").length}点` : "切り抜きなし");
  check("子どもに読める文面（ひらがな）", !!g && /ばんごう|つうしん|きろく/.test(g.__msg.textContent + g.textContent));
  t.net.mode = "ok";
  await t.advance(25_000);
  const sentFinish = t.net.bodies.filter((b) => /finish/.test(b.url)).length;
  check("つながったら自動で画面が消える", !t.gate(), t.gate() ? "まだ出ている" : "消えた");
  check("貯めていた記録がそのまま届く", sentFinish === 1, `finish=${sentFinish}件`);
}

// 4) サーバーに「内容が不正」と断られたら、捨てずに止める。長押しで解除できる
{
  const t = run();
  await t.advance(1500);
  t.net.mode = "400";
  t.page.score = 100;
  await t.advance(5_000);
  const g = t.gate();
  check("断られたら止める", !!g, g ? g.__msg.textContent : "出ていない");
  const attempts = t.net.attempts;
  await t.advance(60_000);
  check("断られた記録は何度も送り直さない", t.net.attempts === attempts, `試行 ${attempts}→${t.net.attempts}`);
  const kept = JSON.parse(t.gm["smm-rejected"] || "[]");
  check("断られた記録を捨てずに残す", kept.length === 1 && kept[0].status === 400, `${kept.length}件`);
  check("勝手には消えない（職員の解除が要る）", !!t.gate());

  if (!t.gate()) {
    // 止まっていなければ、解除の検査はできない（上の検査が失敗として出ている）
    check("短く押しただけでは解除されない", false, "止まっていないため検査できない");
    check("2秒長押しで解除できる", false, "止まっていないため検査できない");
    check("解除後しばらく（9分）は止めない", false, "止まっていないため検査できない");
  } else {
    // 短く押しただけでは解除されない
    const rel = t.gate().children[t.gate().children.length - 1];
    rel.listeners.mousedown.forEach((f) => f({ preventDefault() {} }));
    await t.advance(900);
    rel.listeners.mouseup.forEach((f) => f());
    await t.advance(3_000);
    check("短く押しただけでは解除されない", !!t.gate());

    // 2秒長押しで解除
    t.net.mode = "ok";
    rel.listeners.mousedown.forEach((f) => f({ preventDefault() {} }));
    await t.advance(2_100);
    check("2秒長押しで解除できる", !t.gate());
    await t.advance(9 * 60_000);
    check("解除後しばらく（9分）は止めない", !t.gate());
  }
}

// 5) 問題画面なのに生徒の番号が読めない → 止める。番号が読めれば自動で消える
{
  const t = run({ href: "https://x/V030501?categoryId=1&trainingId=2" });
  await t.advance(3_000);
  check("番号が読めない状態が3秒ではまだ止めない", !t.gate());
  await t.advance(5_000);
  const g = t.gate();
  check("番号が読めない状態が続いたら止める", !!g, g ? g.__msg.textContent : "出ていない");
  t.setUrl("https://x/V030501?categoryId=1&trainingId=2&studentId=10000534");
  await t.advance(3_000);
  check("番号が読めるようになったら自動で消える", !t.gate());
}

// 6) 結果画面で点数は出ているのに生徒の番号が読めない → 送らず、止める
{
  const t = run({ href: "https://x/V030004E?roomId=1" });
  await t.advance(1500);
  t.page.score = 100;
  await t.advance(10_000);
  const sentFinish = t.net.bodies.filter((b) => /finish/.test(b.url)).length;
  check("結果画面で番号が読めないと止める（サーバーに送って断られない）",
    !!t.gate() && sentFinish === 0 && t.net.attempts === 0,
    `gate=${t.gate() ? "出ている" : "なし"} / 送信 ${t.net.attempts}回`);
}

// 7) 番号が要らない画面（生徒選択など）では止めない
{
  const t = run({ href: "https://x/V030000?roomId=1" });
  await t.advance(30_000);
  check("点数もない画面で番号が無くても止めない", !t.gate());
}

// 8) APIキー未設定でも記録を捨てない（貯める）。60秒たったら止める
{
  const t = run({ key: "" });
  await t.advance(1500);
  t.page.score = 100;
  await t.advance(3_000);
  const q = JSON.parse(t.gm["smm-pending"] || "[]");
  check("キー未設定でも記録を捨てずに貯める", q.length === 1, `${q.length}件`);
  await t.advance(65_000);
  const g = t.gate();
  check("キー未設定のまま60秒たったら止める", !!g, g ? g.__msg.textContent : "出ていない");
}

// 9) 止める画面が出ている最中も、サイト側の画面（四隅）に触れる前提を壊さない
{
  const t = run();
  await t.advance(1500);
  t.net.mode = "down";
  t.page.score = 100;
  await t.advance(75_000);
  const g = t.gate();
  const css = g ? g.style.cssText : "";
  const m = css.match(/clip-path:polygon\(([^)]*\)[^;]*)\)/);
  const first = css.match(/clip-path:polygon\((\d+)px 0,/);
  check("切り抜きの隅の大きさが指定されている（96px）", !!first && first[1] === "96", first ? first[1] + "px" : "なし");
}

// 10) 結果画面では送れたかどうかを出し続け、問題の画面では小さく「記録できます」を出す
{
  const url = "https://x/V030004/V030004E?studentId=10000715&roomId=F260528XNG-00001&categoryId=05&trainingId=02";
  const pill = (t) => {
    const el = t.byId.get("smm-rec-indicator");
    return el && el.style.display !== "none" ? el.textContent : "";
  };
  const t = run({ href: url });
  await t.advance(1500);
  t.page.score = 100;
  await t.advance(10_000);
  check("結果画面では「送信できました」を出し続ける", /送信できました/.test(pill(t)), pill(t));
  t.page.score = null; // URLはそのままで次へ進む
  await t.advance(1500);
  check("点数が消えたら表示も消える", !/送信できました/.test(pill(t)), pill(t));

  const n = run({ href: url });
  await n.advance(1500);
  n.net.mode = "down";
  n.page.score = 100;
  await n.advance(5_000);
  check("送れない時は「まだ送れていません」を出す", /まだ送れていません/.test(pill(n)), pill(n));
  n.net.mode = "ok";
  await n.advance(25_000);
  check("送り直せたら「送信できました」に変わる", /送信できました/.test(pill(n)), pill(n));

  const q = run({ href: "https://x/V030501?studentId=10000715&categoryId=05&trainingId=02" });
  await q.advance(5_000);
  check("問題の画面では小さく「記録できます」", pill(q) === "📡 記録できます", pill(q));

  // 11) ホーム画面は3秒で消え、ボタンを押すと小さな帯だけ出る
  const home = "https://x/V000104/V000104L?roomId=F260528XNG-00001";
  const card = (t) => {
    const el = t.byId.get("smm-home-card");
    return !!el && !!el.parentElement;
  };
  const h = run({ href: home });
  await h.advance(2_100);
  check("ホーム画面ではまずカードと帯を出す", card(h) && /記録できます/.test(pill(h)), pill(h));
  await h.advance(5_000);
  check("3秒たつとカードも帯も消える", !card(h) && pill(h) === "", pill(h));
  h.tap();
  await h.advance(1_500);
  check("ボタンを押すと小さな帯だけ出る", !card(h) && /記録できます/.test(pill(h)), pill(h));

  // 問題の画面がホーム画面と同じURLでも、途中で別の番地を通っても、帯は消さない
  h.setUrl("https://x/V000101/V000101L");
  await h.advance(2_100);
  h.setUrl(home);
  await h.advance(10_000);
  check("別の番地を通って同じURLの問題に戻っても帯は消えない", /記録できます/.test(pill(h)), pill(h));

  const down = run({ href: home, mode: "down" });
  await down.advance(10_000);
  check("記録できないときは3秒たっても消さない", card(down) && /記録できません/.test(pill(down)), pill(down));
}

console.log(`検査対象: ${SRC}`);
console.log(out.join("\n"));
console.log(out.some((x) => x.includes("FAIL")) ? "\n=== 失敗あり ===" : "\n=== すべて成功 ===");
process.exit(out.some((x) => x.includes("FAIL")) ? 1 : 0);
