// ==UserScript==
// @name         支援教材 学習記録ブリッジ
// @namespace    support-material-manager
// @version      2.8.2
// @description  brain-program の学習開始・結果を支援教材管理アプリへ自動送信します（拡張機能版と同じ動き）。
// @author       支援教材管理アプリ
// @match        *://*/*
// @include      *
// @connect      support-material-manager.vercel.app
// @updateURL    https://support-material-manager.vercel.app/support-material-bridge.user.js
// @downloadURL  https://support-material-manager.vercel.app/support-material-bridge.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

// ★ 上のメタデータブロック（==UserScript== 〜 ==/UserScript==）の中には、
//    「// @項目 値」の行だけを書くこと。説明文を混ぜてはいけない。
//    特に「// @match は〜」のように書くと、Tampermonkey が壊れた @match として
//    読み込み、対象ページの判定が働かなくなる（実際にそれで動かなくなった）。
//    説明は必ずこの位置（ブロックの外）に書く。
//
// 対象は全サイトにしてあるが、実際に動くのは brain-program のページだけで、
// それ以外のサイトでは最初の1行で何もせず終了する。
// @match は Chrome 由来の書式で、ホスト名の部分にポート番号を持てない。
// brain-program は :3000 で動いているため @match だけでは取りこぼす。
// @include はポートを含めて素直に一致するので、両方を並べている。
//
// 拡張機能版（extension/）を1ファイルにまとめたもの。
// Chrome拡張が入れられない端末（Misesなど）で、Tampermonkeyから同じことをする。
//
// このファイルは公開URLに置くため、APIキーは書き込んでいない。
// 初回に1回だけ入力してもらい、Tampermonkeyの中に保存する。
// （キーを書いたまま公開すると、誰でもアプリにデータを送れてしまうため）

(function () {
  "use strict";

  // ここと @version は必ず揃える。Tampermonkey は @version を見て自動更新するため、
  // 揃っていないと「画面には新しい番号が出るのに更新が配られない」状態になる。
  const VERSION = "2.8.2";

  /**
   * 長押しで出るメニュー・文字選択を止める。
   *
   * タブレットで「連れてって」などの長押し操作をすると、ブラウザの長押しメニューや
   * Tampermonkey の項目が出てしまい、サイト側の操作が成立しないことがある。
   * brain-program のページでだけ止める。入力欄では止めない（キーの入力ができなくなるため）。
   */
  function suppressLongPressMenu() {
    const isEditable = (t) => {
      if (!t || !t.tagName) return false;
      const tag = String(t.tagName).toUpperCase();
      return tag === "INPUT" || tag === "TEXTAREA" || t.isContentEditable;
    };
    const block = (e) => {
      if (!isEditable(e.target)) e.preventDefault();
    };
    document.addEventListener("contextmenu", block, true);
    document.addEventListener("selectstart", block, true);
    // Android の長押しで出る吹き出し（コピー等）も抑える
    const style = document.createElement("style");
    style.textContent =
      "body,body *{-webkit-touch-callout:none!important;}" +
      "input,textarea,[contenteditable]{-webkit-touch-callout:default!important;" +
      "-webkit-user-select:text!important;user-select:text!important;}";
    (document.head || document.documentElement).appendChild(style);
  }

  // ---- 学習専用モード（キオスク） ----
  //
  // タブレットは brain-program 専用機として使う。ところがアプリ固定では
  // 「Mises から出られない」までしか守れず、ブラウザの中では YouTube でも
  // どこでも開けてしまう。そこでスクリプト側で、許可したサイト以外を塞ぐ。
  //
  // 切り替えは Tampermonkey のメニューから。生徒はそこまで辿り着かないが、
  // 職員は解除できる。既定はOFF（勝手に塞がない）。
  const KIOSK_STORE = "smm-kiosk";
  const ALLOW_HOST = /brain-program|support-material-manager\.vercel\.app/i;

  function kioskOn() {
    try {
      return GM_getValue(KIOSK_STORE, "0") === "1";
    } catch {
      return false;
    }
  }

  // メニューは「塞がれた画面」からも使えないと解除できないので、
  // 対象サイトの判定より前に登録しておく。
  try {
    GM_registerMenuCommand(
      (kioskOn() ? "■ " : "□ ") + "学習専用モード（他サイトを開かせない）",
      () => {
        const next = !kioskOn();
        try {
          GM_setValue(KIOSK_STORE, next ? "1" : "0");
        } catch {
          /* 保存できない環境では切り替えられない */
        }
        alert("学習専用モードを " + (next ? "ON" : "OFF") + " にしました。");
        location.reload();
      }
    );
  } catch {
    /* メニューに登録できない環境では何もしない */
  }

  /** 許可していないサイトを、画面ごと覆って使えなくする */
  function showBlockedScreen() {
    const draw = () => {
      const root = document.body || document.documentElement;
      if (!root) return setTimeout(draw, 200);
      if (document.getElementById("smm-blocked")) return;

      try {
        window.stop();
      } catch {
        /* 読み込みを止められなくても覆えば十分 */
      }

      const o = document.createElement("div");
      o.id = "smm-blocked";
      o.style.cssText =
        "position:fixed;inset:0;z-index:2147483647;background:#0f172a;" +
        "color:#fff;display:flex;flex-direction:column;align-items:center;" +
        "justify-content:center;gap:20px;padding:24px;text-align:center;" +
        "font:400 18px/1.7 sans-serif;";

      const t = document.createElement("div");
      t.textContent = "このタブレットは学習専用です";
      t.style.cssText = "font-size:26px;font-weight:700;";

      const m = document.createElement("div");
      m.textContent = "このページは開けません。下のボタンから学習に戻ってください。";
      m.style.cssText = "font-size:17px;color:#cbd5e1;";

      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "学習に戻る";
      b.style.cssText =
        "padding:16px 28px;border:0;border-radius:14px;cursor:pointer;" +
        "background:#059669;color:#fff;font-size:20px;font-weight:700;";
      b.addEventListener("click", () => {
        location.href = "https://www.brain-program-001.com:3000/";
      });

      const note = document.createElement("div");
      note.textContent =
        "職員の方へ：解除は Tampermonkey のメニュー →「学習専用モード」から行えます。";
      note.style.cssText = "font-size:12px;color:#64748b;margin-top:8px;";

      o.appendChild(t);
      o.appendChild(m);
      o.appendChild(b);
      o.appendChild(note);
      root.appendChild(o);
    };
    draw();
    // サイト側の描画で消されても出し直す
    setInterval(draw, 700);
  }

  if (kioskOn() && !ALLOW_HOST.test(location.hostname)) {
    showBlockedScreen();
    return;
  }

  // ---- 動作確認モード ----
  // URLの末尾に #smmtest を付けて開くと、どのサイトでも青い帯を出す。
  // 「Tampermonkeyがスクリプトを注入できているか」だけを、全画面表示や
  // サイト側の作りに邪魔されない普通のページで確かめるためのもの。
  // 例: https://example.com/#smmtest
  const DIAG = /smmtest/i.test(location.hash);
  const IS_TARGET = /brain-program/i.test(location.hostname);

  // brain-program 以外のサイトでは何もしない（全サイト対象にしているため）
  if (!IS_TARGET && !DIAG) return;

  if (DIAG) showDiagBanner();
  if (!IS_TARGET) return;

  // ---- 二重起動の防止 ----
  // 拡張機能・ユーザースクリプト・ブックマークレットが同じ端末に入っていると、
  // それぞれが同じ結果を送り、記録が重複する（実際に同じ内容が3件並んだ）。
  // 実行環境が分かれていて window を共有しないため、共有できる DOM
  // （html要素の属性）に印を置き、先に動いた1つだけが記録する。
  // ★ 属性名は拡張機能・ブックマークレットと必ず同じにすること。
  //   違う名前にすると互いを認識できず、重複を防げない（一度それで外した）。
  var SMM_OWNER_ATTR = "data-smm-bridge-owner";
  var smmOwner = document.documentElement.getAttribute(SMM_OWNER_ATTR);
  if (smmOwner) {
    console.log(
      "[学習記録ブリッジ] 既に " + smmOwner + " が動いているため、こちらは停止します"
    );
    return;
  }
  document.documentElement.setAttribute(SMM_OWNER_ATTR, "ユーザースクリプト");

  function showDiagBanner() {
    const draw = () => {
      const root = document.fullscreenElement || document.body;
      if (!root) return setTimeout(draw, 300);
      let d = document.getElementById("smm-diag");
      if (!d) {
        d = document.createElement("div");
        d.id = "smm-diag";
        d.style.cssText =
          "position:fixed;top:0;left:0;right:0;z-index:2147483647;" +
          "background:#2563eb;color:#fff;font:700 13px/1.6 sans-serif;" +
          "padding:8px;text-align:center;";
      }
      if (d.parentElement !== root) root.appendChild(d);
      d.textContent =
        "✅ 動作確認 v" +
        VERSION +
        " ／ host=" +
        location.hostname +
        " ／ 記録対象=" +
        (IS_TARGET ? "はい" : "いいえ");
    };
    draw();
    setInterval(draw, 1000);
  }

  const CONFIG = {
    // 送信先（支援教材管理アプリ）
    apiBase: "https://support-material-manager.vercel.app",
    // 結果画面と判定するURLパターン（どれかに一致すれば結果画面）
    resultUrlPattern: /V030002M|V030004E|V030000/i,
    // 問題（学習開始）画面と判定するURLパターン
    startUrlPattern: /V0305\d{2}/i,
    // ログイン後に最初に出る画面（大きな確認カードはここだけに出す）
    homeUrlPattern: /\/V000104\//i,
    // 生徒の移動・ログインなど、問題ではない画面（小さな帯を出す）
    naviUrlPattern: /\/V0001\d{2}\//i,
    // デバッグログを出す
    debug: true,
  };

  function log(...a) {
    if (CONFIG.debug) console.log("[学習記録ブリッジ]", ...a);
  }

  // ---- APIキー（初回だけ入力してもらい、以後は保存したものを使う） ----
  const KEY_STORE = "smm-api-key";

  function storedKey() {
    try {
      return GM_getValue(KEY_STORE, "") || "";
    } catch {
      return "";
    }
  }

  // キーの入力に prompt() は使わない。
  // Android のブラウザでは prompt が抑制されることがあり、そこで処理が
  // 止まると画面に何も出ないまま動かなくなるため、ポップアップ内の入力欄で受け取る
  function saveKey(k) {
    try {
      GM_setValue(KEY_STORE, k);
    } catch {
      // 保存できない環境では、この画面を開いている間だけ有効
    }
  }

  let apiKey = storedKey();

  // あとからキーを入れ直したいときのために、メニューからもポップアップを開けるようにする
  try {
    GM_registerMenuCommand("APIキーを入力・変更する", () => {
      try {
        sessionStorage.removeItem(POPUP_SHOWN_KEY);
      } catch {
        // 消せなくてもポップアップは開く
      }
      showStartPopup();
    });
  } catch {
    // メニューに登録できない環境では何もしない
  }

  // ---- 送信 ----
  // GM_xmlhttpRequest があればそちらを使う（サイト側のCSPに邪魔されないため）。
  // 無ければ通常の fetch で送る（APIはCORSを許可している）
  function postOnceRaw(path, data) {
    if (!apiKey) {
      log("APIキーが未設定のため送信しません");
      return Promise.resolve({ ok: false, noKey: true });
    }
    const url = CONFIG.apiBase + path;
    const body = JSON.stringify(data);
    const headers = { "Content-Type": "application/json", "x-api-key": apiKey };

    if (typeof GM_xmlhttpRequest === "function") {
      return new Promise((resolve) => {
        GM_xmlhttpRequest({
          method: "POST",
          url,
          headers,
          data: body,
          onload: (res) => {
            log("POST", path, res.status, res.responseText);
            resolve({ ok: res.status >= 200 && res.status < 300, status: res.status });
          },
          onerror: (e) => {
            log("POST失敗", path, e);
            resolve({ ok: false });
          },
        });
      });
    }

    return fetch(url, { method: "POST", headers, body })
      .then((res) => {
        log("POST", path, res.status);
        return { ok: res.ok, status: res.status };
      })
      .catch((e) => {
        log("POST失敗", path, e);
        return { ok: false };
      });
  }

  // 通信が詰まって返事が来ないとき、いつまでも待たないための上限（ミリ秒）。
  // 教室で何台も同時に使うと通信が詰まり、返事が来ないまま止まることがある。
  // 止まったままだと「失敗」にも「成功」にもならず、未送信として保存されないため、
  // 結果画面を離れた時点で記録が失われていた。時間切れは失敗として扱い、保存して再送する。
  const POST_TIMEOUT_MS = 15000;

  function postOnce(path, data) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        log("POSTが時間切れ", path);
        resolve({ ok: false, timeout: true });
      }, POST_TIMEOUT_MS);
      postOnceRaw(path, data).then((r) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(r);
      });
    });
  }

  // ---- 未送信データの保存と自動再送 ----
  // 送信に失敗したぶんは Tampermonkey の保存領域に貯めておき、あとから送り直す。
  // ここはページを読み込み直しても、ブラウザを閉じても残るので、
  // 通信が切れていた時間帯の記録も、次につながったときにまとめて送られる。
  // 2026-09-15 に、鍵の不一致で丸一日ぶんの記録が失われた事故があったため入れている。
  const QUEUE_STORE = "smm-pending";
  const MAX_QUEUE = 300; // これを超えたら古いものから捨てる
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // これより古いものは諦める
  const RETRY_INTERVAL_MS = 10000; // 再送を試みる間隔
  const MAX_CONSECUTIVE_FAIL = 3; // 連続で失敗したら、今回は打ち切る

  // ---- 送れないときに作業を止める（v2.2.0〜） ----
  // 帯が赤くなるだけでは気づかれず、記録が取れないまま学習が進んでしまった。
  // そこで、送れない状態が続いたら画面を覆って、生徒が先へ進めないようにする。
  const GATE_AFTER_MS = 60000; // 送れないまま、これだけ経ったら止める（一瞬の通信の乱れでは止めない）
  const NOID_AFTER_MS = 5000; // 生徒の番号が読めない状態が、これだけ続いたら止める
  const RELEASE_HOLD_MS = 2000; // 職員が解除するときの長押しの長さ
  const SNOOZE_MS = 10 * 60 * 1000; // 解除したあと、この間は止めない
  const CORNER_PX = 96; // 四隅は覆わない（brain-program の強制終了が四隅の操作のため）
  const REJECT_STORE = "smm-rejected"; // サーバーに「内容が不正」と断られた記録（診断用に残す）
  const SNOOZE_STORE = "smm-gate-snooze";
  const MAX_REJECTED = 50;

  function loadQueue() {
    try {
      const q = JSON.parse(GM_getValue(QUEUE_STORE, "[]"));
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  }

  function saveQueue(q) {
    try {
      GM_setValue(QUEUE_STORE, JSON.stringify(q.slice(-MAX_QUEUE)));
    } catch {
      /* 保存できない環境では諦める */
    }
  }

  function pendingCount() {
    return loadQueue().length;
  }

  /**
   * 再送しても直らない失敗かどうか。
   * 中身が悪い場合は何度送っても同じなので捨てる。
   * 401/403 は鍵や設定を直せば通るようになるため、残して再送する。
   */
  function isPermanentFailure(status) {
    return status === 400 || status === 404 || status === 413 || status === 422;
  }

  let flushing = false;
  let flushStartedAt = 0;
  let lastFlushAt = 0;
  /** 再送処理がこれ以上続いたら、固まったとみなして解除する */
  const FLUSH_STALE_MS = 90000;

  /** 溜まっている未送信データを順に送る */
  function flush(force) {
    const now = Date.now();
    if (flushing && now - flushStartedAt > FLUSH_STALE_MS) {
      log("再送処理が固まっていたため解除します");
      flushing = false;
    }
    if (flushing) return Promise.resolve();
    if (!force && now - lastFlushAt < RETRY_INTERVAL_MS) return Promise.resolve();
    flushing = true;
    flushStartedAt = now;
    lastFlushAt = now;

    const q = loadQueue().filter((it) => now - it.at < MAX_AGE_MS);
    if (q.length === 0) {
      saveQueue([]);
      flushing = false;
      return Promise.resolve();
    }
    log("再送を試みます。未送信", q.length, "件");

    const keep = [];
    let consecutiveFail = 0;
    let i = 0;

    function step() {
      // 続けて失敗するなら今はつながっていないと判断し、残りは次回に回す
      if (consecutiveFail >= MAX_CONSECUTIVE_FAIL) {
        for (let k = i; k < q.length; k++) keep.push(q[k]);
        return Promise.resolve();
      }
      if (i >= q.length) return Promise.resolve();
      const item = q[i++];
      return postOnce(item.path, item.data).then((r) => {
        if (r.ok) {
          consecutiveFail = 0;
          return step();
        }
        if (r.status && isPermanentFailure(r.status)) {
          log("再送しても直らないため、送り直しの対象から外します", item, r);
          addRejected(item.path, item.data, r.status, item.at);
          consecutiveFail = 0;
          return step();
        }
        item.tries += 1;
        consecutiveFail += 1;
        keep.push(item);
        return step();
      });
    }

    return step().then(
      () => {
        saveQueue(keep);
        flushing = false;
        if (keep.length === 0) log("未送信はすべて送信できました");
        paintIndicator();
        updateGate();
      },
      () => {
        flushing = false;
      }
    );
  }

  /** 送る。失敗したら保存して、あとで自動的に送り直す。 */
  function post(path, data) {
    return postOnce(path, data).then((r) => {
      if (r.ok) {
        flush(true); // 送れる状態なら、溜まっていたぶんもこの機会に流す
        return r;
      }
      // サーバーに「内容が不正」と断られた。何度送っても通らないので送り直しはしないが、
      // 黙って捨てると取りこぼしに気づけないため、記録を残して画面を止める。
      if (r.status && isPermanentFailure(r.status)) {
        addRejected(path, data, r.status, Date.now());
        updateGate();
        return r;
      }
      // キー未設定・通信失敗・サーバー不調は、直れば通るので貯めて送り直す。
      // （キー未設定のときも貯める。キーを入れた時点で、貯まったぶんが送られる）
      const q = loadQueue();
      q.push({ path, data, at: Date.now(), tries: 0 });
      saveQueue(q);
      log("未送信として保存しました。未送信", Math.min(q.length, MAX_QUEUE), "件");
      paintIndicator();
      return r;
    });
  }

  // ---- 断られた記録の保管 ----
  function loadRejected() {
    try {
      const q = JSON.parse(GM_getValue(REJECT_STORE, "[]"));
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  }

  function saveRejected(q) {
    try {
      GM_setValue(REJECT_STORE, JSON.stringify(q.slice(-MAX_REJECTED)));
    } catch {
      /* 保存できない環境では諦める */
    }
  }

  /** 古い記録（半日より前）は、いま画面を止める理由にしない（確認済みとして残すだけ） */
  function addRejected(path, data, status, at) {
    const q = loadRejected();
    const stale = Date.now() - at > 12 * 60 * 60 * 1000;
    q.push({ path, data, status, at, ack: stale });
    saveRejected(q);
  }

  // ---- 画面すみの「記録中」表示（動いているか一目で分かるように） ----
  // 全画面表示の最中は、全画面になっている要素の中に入れないと画面に出てこない。
  // brain-program を全画面で使っていると、帯もポップアップも作られているのに
  // 何も見えない状態になる（実際にそれで動いていないように見えていた）。
  function uiRoot() {
    return (
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.body
    );
  }

  function ensureIndicator() {
    const root = uiRoot();
    if (!root) return null;
    let el = document.getElementById("smm-rec-indicator");
    if (!el) {
      el = document.createElement("div");
      el.id = "smm-rec-indicator";
      // ★ 画面の四隅は絶対に覆わないこと。
      //   brain-program の強制終了は「左上・右上・左下・右下を押す」操作で、
      //   横幅いっぱいの帯にしていたら上の2つが押せなくなった。
      //   そのため上部中央だけに小さく出す。幅も内容ぶんに留める。
      //   右下・左下も、サイト側のボタンと重なるので使わない。
      el.style.cssText =
        "position:fixed;top:0;left:50%;transform:translateX(-50%);" +
        "z-index:2147483647;background:rgba(16,185,129,.95);color:#fff;" +
        "font:700 12px/1.9 sans-serif;padding:0 12px;" +
        "border-radius:0 0 10px 10px;max-width:56vw;white-space:nowrap;" +
        "overflow:hidden;text-overflow:ellipsis;" +
        "box-shadow:0 1px 6px rgba(0,0,0,.35);" +
        "pointer-events:none;user-select:none;";
      el.textContent = "📡 記録中 v" + VERSION;
    }
    // 全画面の出入りで置き場所が変わるので、毎回いまの置き場所へ付け替える
    if (el.parentElement !== root) root.appendChild(el);
    // キーが未設定のあいだは、帯そのものを入力欄への入口にする。
    // ポップアップやTampermonkeyのメニューに頼ると、出ない・見つからないときに
    // 入力する手段が無くなって詰んでしまうため（実際に起きた）。
    el.style.pointerEvents = apiKey ? "none" : "auto";
    el.style.cursor = apiKey ? "" : "pointer";
    if (!el.__bound) {
      el.__bound = true;
      el.addEventListener("click", () => {
        if (!apiKey) showStartPopup();
      });
    }
    return el;
  }

  /**
   * いま出ている結果が送れたかどうか。結果画面（点数が見えている間）だけ値を返す。
   * sending=送信中 / waiting=まだ送れていない / rejected=断られた / ok=送れた
   */
  function resultStatus() {
    if (!CONFIG.resultUrlPattern.test(location.href)) return null;
    // awayCount は点数が見えなくなるとすぐ増える。URLが結果画面のまま次へ進んでも出さない
    if (lastFinishSig === "" || awayCount > 0) return null;
    const mine = (x) => x.data && x.data.eventId === finishEventId;
    if (loadRejected().some(mine)) return "rejected";
    if (finishInFlight) return "sending";
    if (loadQueue().some(mine)) return "waiting";
    return "ok";
  }

  const RESULT_LOOK = {
    ok: ["✓ 送信できました", "rgba(5,150,105,.97)"],
    sending: ["… 送信しています", "rgba(37,99,235,.97)"],
    waiting: ["⚠ まだ送れていません（自動で送り直します）", "rgba(220,38,38,.97)"],
    rejected: ["⚠ 送信できませんでした（先生を呼んでください）", "rgba(220,38,38,.97)"],
  };

  /**
   * 帯に今の状態を描く。
   *
   * 問題をやっている間も、上に小さく出し続ける（v2.8.0〜）。文章が隠れないよう短い文にする。
   * ホーム画面では、記録できると確かめて3秒たったら消す。
   * 結果画面では、送れたかどうかを画面にいる間ずっと出す。
   */
  function paintIndicator() {
    const el = ensureIndicator();
    if (!el) return;
    const result = resultStatus();
    const navi = isNaviScreen();
    trackHomeVisit();
    checkIfDue();
    el.style.display = result || !homeHidden() ? "" : "none";
    el.style.fontSize = result ? "16px" : "12px";
    // 結果の表示は読めるように、ホーム画面の帯より幅を広げる（四隅は覆わない）
    el.style.maxWidth = result ? "calc(100vw - 224px)" : "56vw";
    el.style.whiteSpace = result ? "normal" : "nowrap";
    const pending = pendingCount();
    if (result) {
      el.textContent = RESULT_LOOK[result][0];
      el.style.background = RESULT_LOOK[result][1];
    } else if (!apiKey) {
      el.textContent = "⚠ APIキー未設定 － ここを押して入力";
      el.style.background = "rgba(217,119,6,.95)";
    } else if (pending > 0) {
      el.textContent = "⚠ 未送信 " + pending + "件（自動で送り直します）";
      el.style.background = "rgba(220,38,38,.95)"; // 赤：送れていない
    } else if (home.state === "ok") {
      // 問題の画面では文章を隠さないよう、版の番号を付けずに短くする
      el.textContent = "📡 記録できます" + (navi ? " v" + VERSION : "");
      el.style.background = "rgba(16,185,129,.95)"; // 緑：正常
    } else if (home.state === "idle" || home.state === "checking") {
      el.textContent = "📡 記録できるか確認中… v" + VERSION;
      el.style.background = "rgba(37,99,235,.95)";
    } else {
      // 確認に通っていないのに「記録できます」とは出さない
      el.textContent = "⚠ いま 記録できません（先生を呼んでください）";
      el.style.background = "rgba(220,38,38,.95)";
    }
  }

  // ---- 送れないときに、画面を覆って作業を止める ----
  // 止める理由は4つ。どれも「このまま進むと記録が残らない」状態。
  //   send     … 送れないまま20秒経った（通信切れ・サーバー不調）。直れば自動で消える
  //   nokey    … APIキーが未設定で、送れないまま20秒経った
  //   rejected … サーバーに「内容が不正」と断られた（送り直しても通らない。職員の解除が必要）
  //   noid     … 問題・結果の画面なのに、生徒の番号が読めない状態が5秒続いた
  //
  // ★ 画面の四隅は覆わないこと。brain-program の強制終了は四隅を押す操作で、
  //   覆うと押せなくなる。十字の形に切り抜いて、四隅だけサイトに触れるようにしてある。
  // ★ 職員が解除できる道を必ず残すこと。通信が長く落ちたときに、台が使えないままになる。
  let noidStartAt = 0; // 問題画面なのに生徒の番号が読めなくなった時刻（0＝読めている）
  let noidFinishAt = 0; // 結果画面なのに生徒の番号が読めなくなった時刻
  let memSnooze = 0; // 解除の記録を保存できない環境のための、メモリ上の控え
  let gateTicks = 0; // 止める条件が続いている回数（一瞬の通信中で出し入れしないため）
  const GATE_CONFIRM_TICKS = 4; // 700ms × 4 ≒ 2.8秒続いたら出す

  function snoozeUntil() {
    let saved = 0;
    try {
      saved = parseInt(GM_getValue(SNOOZE_STORE, "0"), 10) || 0;
    } catch {
      /* 読めなければメモリ上の値だけ使う */
    }
    return Math.max(saved, memSnooze);
  }

  /** いま画面を止める理由。止めなくてよければ null */
  function computeGate() {
    const now = Date.now();
    if (now < snoozeUntil()) return null;

    const q = loadQueue();
    if (q.length > 0) {
      let oldest = now;
      for (let i = 0; i < q.length; i++) if (q[i].at < oldest) oldest = q[i].at;
      if (now - oldest >= GATE_AFTER_MS) {
        return { kind: apiKey ? "send" : "nokey", count: q.length };
      }
    }

    const rejected = loadRejected().filter((x) => !x.ack);
    if (rejected.length > 0) return { kind: "rejected", count: rejected.length };

    if (
      (noidStartAt && now - noidStartAt >= NOID_AFTER_MS) ||
      (noidFinishAt && now - noidFinishAt >= NOID_AFTER_MS)
    ) {
      return { kind: "noid", count: 0 };
    }
    return null;
  }

  const GATE_TEXT = {
    send: {
      msg: "つうしんが できていません。つながると じどうで なおります。",
      detail: (g) => "未送信 " + g.count + "件。自動で送り直しています。",
    },
    nokey: {
      msg: "きろくの せっていが おわっていません。",
      detail: (g) => "APIキーが未設定です（未送信 " + g.count + "件）。職員がキーを入力してください。",
    },
    rejected: {
      msg: "きろくが うけつけられませんでした。",
      detail: (g) => "サーバーに記録を断られました（" + g.count + "件）。職員が確認してください。",
    },
    noid: {
      msg: "せいとの ばんごうが よみとれません。",
      detail: () => "生徒の番号が画面から読み取れないため、記録できません。職員が確認してください。",
    },
  };

  /** 十字の形（四隅だけ抜く）の切り抜き指定 */
  function crossClip() {
    const c = CORNER_PX + "px";
    const r = "calc(100% - " + c + ")";
    return (
      "polygon(" +
      [
        c + " 0", r + " 0", r + " " + c, "100% " + c,
        "100% " + r, r + " " + r, r + " 100%", c + " 100%",
        c + " " + r, "0 " + r, "0 " + c, c + " " + c,
      ].join(",") +
      ")"
    );
  }

  function releaseGate() {
    memSnooze = Date.now() + SNOOZE_MS;
    try {
      GM_setValue(SNOOZE_STORE, String(memSnooze));
    } catch {
      /* メモリ上の控えだけで続ける */
    }
    // 断られた記録は確認済みにする（記録そのものは診断用に残す）
    const rej = loadRejected();
    rej.forEach((x) => {
      x.ack = true;
    });
    saveRejected(rej);
    gateTicks = 0;
    updateGate();
  }

  function buildGate() {
    const o = document.createElement("div");
    o.id = "smm-gate";
    const clip = crossClip();
    o.style.cssText =
      "position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;" +
      "background:rgba(15,23,42,.96);color:#fff;display:flex;flex-direction:column;" +
      "align-items:center;justify-content:center;gap:14px;" +
      "padding:24px " + (CORNER_PX + 16) + "px;text-align:center;" +
      "font:400 18px/1.7 sans-serif;touch-action:none;" +
      "-webkit-clip-path:" + clip + ";clip-path:" + clip + ";";

    const title = document.createElement("div");
    title.textContent = "⚠ 送信できません";
    title.style.cssText = "font-size:30px;font-weight:700;color:#fca5a5;";

    const msg = document.createElement("div");
    msg.style.cssText = "font-size:22px;font-weight:700;";

    const help = document.createElement("div");
    help.textContent = "せんせいを よんでください";
    help.style.cssText = "font-size:22px;color:#fde68a;font-weight:700;";

    const detail = document.createElement("div");
    detail.style.cssText = "font-size:14px;color:#cbd5e1;";

    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "いま おくりなおす";
    retry.style.cssText =
      "padding:14px 28px;border:0;border-radius:14px;cursor:pointer;" +
      "background:#059669;color:#fff;font-size:20px;font-weight:700;";
    retry.addEventListener("click", () => {
      detail.textContent = "送信しています…";
      flush(true).then(updateGate);
    });

    // キー未設定で止まったときの入口。帯はこの画面の下に隠れてしまうため、ここにも置く
    const keyBtn = document.createElement("button");
    keyBtn.type = "button";
    keyBtn.textContent = "APIキーを入力する（職員用）";
    keyBtn.style.cssText =
      "padding:10px 16px;border:1px solid #64748b;border-radius:10px;" +
      "background:transparent;color:#cbd5e1;font-size:14px;cursor:pointer;";
    keyBtn.addEventListener("click", () => {
      try {
        sessionStorage.removeItem(POPUP_SHOWN_KEY);
      } catch {
        /* 消せなくてもポップアップは開く */
      }
      showStartPopup();
    });

    // 職員用の解除。誤って押さないよう、2秒の長押しにしている
    const rel = document.createElement("button");
    rel.type = "button";
    const relLabel = "職員用：2秒長押しで解除（10分間は止めません）";
    rel.textContent = relLabel;
    rel.style.cssText =
      "margin-top:10px;padding:10px 16px;border:1px solid #64748b;border-radius:10px;" +
      "background:transparent;color:#94a3b8;font-size:13px;cursor:pointer;" +
      "-webkit-user-select:none;user-select:none;";
    let holdTimer = null;
    const startHold = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      rel.textContent = "そのまま押し続けてください…";
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTimer = null;
        releaseGate();
      }, RELEASE_HOLD_MS);
    };
    const cancelHold = () => {
      clearTimeout(holdTimer);
      holdTimer = null;
      rel.textContent = relLabel;
    };
    rel.addEventListener("touchstart", startHold);
    rel.addEventListener("mousedown", startHold);
    ["touchend", "touchcancel", "mouseup", "mouseleave"].forEach((ev) =>
      rel.addEventListener(ev, cancelHold)
    );
    rel.addEventListener("contextmenu", (e) => e.preventDefault());

    o.appendChild(title);
    o.appendChild(msg);
    o.appendChild(help);
    o.appendChild(detail);
    o.appendChild(retry);
    o.appendChild(keyBtn);
    o.appendChild(rel);
    o.__msg = msg;
    o.__detail = detail;
    o.__retry = retry;
    o.__keyBtn = keyBtn;
    return o;
  }

  /** 止める条件を見て、画面を出す／消す。送れれば自動で消える */
  function updateGate() {
    const g = computeGate();
    const existing = document.getElementById("smm-gate");
    if (!g) {
      gateTicks = 0;
      if (existing) existing.remove();
      return;
    }
    gateTicks += 1;
    if (!existing && gateTicks < GATE_CONFIRM_TICKS) return;

    const root = uiRoot();
    if (!root) return;
    const o = existing || buildGate();
    // 全画面の出入りで置き場所が変わるので、毎回いまの置き場所へ付け替える
    if (o.parentElement !== root) root.appendChild(o);
    const t = GATE_TEXT[g.kind];
    if (o.__msg.textContent !== t.msg) o.__msg.textContent = t.msg;
    // 「送信しています…」の表示を勝手に戻さないよう、種類が変わったときだけ書き換える
    if (o.__kind !== g.kind || o.__count !== g.count) {
      o.__detail.textContent = t.detail(g);
      o.__kind = g.kind;
      o.__count = g.count;
    }
    // 再送が意味を持つのは「送れていない」ときだけ
    o.__retry.style.display = g.kind === "send" ? "" : "none";
    o.__keyBtn.style.display = g.kind === "nokey" ? "" : "none";
    if (!existing) log("送れないため、画面を止めました:", g.kind);
  }

  // ---- ログイン後の最初の画面（生徒選択画面）で出す確認ポップアップ ----
  // 右下の小さな「📡 記録中」だけでは気づきにくいため、記録が動いていることを
  // 画面の真ん中で大きく知らせる。タブごとに1回だけ出し、OKを押すまで消えない。
  const POPUP_SHOWN_KEY = "smm-start-popup-shown";

  // ログイン画面かどうか（パスワード入力欄があるうちはログイン画面とみなす）
  function isLoginScreen() {
    return !!document.querySelector('input[type="password"]');
  }

  function showStartPopup() {
    if (document.getElementById("smm-start-popup")) return;

    const overlay = document.createElement("div");
    overlay.id = "smm-start-popup";
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;display:flex;" +
      "align-items:center;justify-content:center;padding:16px;" +
      "background:rgba(0,0,0,.45);font:400 16px/1.6 sans-serif;";

    const card = document.createElement("div");
    card.style.cssText =
      "background:#fff;border-radius:16px;padding:28px 24px;max-width:420px;width:100%;" +
      "box-shadow:0 8px 32px rgba(0,0,0,.35);text-align:center;color:#18181b;";

    const title = document.createElement("div");
    const ready = !!apiKey;
    title.textContent = ready ? "📡 学習記録ブリッジ ON" : "⚠ APIキーが未設定です";
    title.style.cssText =
      "font-size:22px;font-weight:700;margin-bottom:12px;color:" +
      (ready ? "#059669" : "#d97706") +
      ";";

    const body = document.createElement("div");
    body.textContent = ready
      ? "学習の開始と結果は、支援教材管理アプリへ自動で記録されます。"
      : "このままでは記録されません。下の欄にAPIキーを貼り付けて保存してください。";
    body.style.cssText = "font-size:16px;color:#3f3f46;margin-bottom:22px;";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "OK";
    // タブレットで押しやすいように大きめのボタンにする
    btn.style.cssText =
      "width:100%;padding:14px 20px;border:0;border-radius:12px;cursor:pointer;" +
      "background:" + (ready ? "#059669" : "#d97706") + ";color:#fff;font-size:18px;font-weight:700;";
    btn.addEventListener("click", () => overlay.remove());

    // APIキーの入力欄（未設定のときは最初から開いておく）
    const keyBox = document.createElement("div");
    keyBox.style.cssText = "margin-top:10px;" + (ready ? "display:none;" : "");

    const keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.value = apiKey;
    keyInput.placeholder = "APIキーを貼り付け";
    keyInput.autocapitalize = "off";
    keyInput.spellcheck = false;
    keyInput.style.cssText =
      "width:100%;padding:12px;border:1px solid #d4d4d8;border-radius:10px;" +
      "font-size:15px;color:#18181b;background:#fff;";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.textContent = "APIキーを保存";
    saveBtn.style.cssText =
      "width:100%;margin-top:8px;padding:12px 20px;border:0;border-radius:10px;" +
      "cursor:pointer;background:#3f3f46;color:#fff;font-size:15px;font-weight:700;";
    saveBtn.addEventListener("click", () => {
      apiKey = keyInput.value.trim();
      saveKey(apiKey);
      overlay.remove();
      ensureIndicator();
      showStartPopup();
      // キーが入ったので、貯まっていたぶんをすぐ送る（止まっていた画面も自動で消える）
      flush(true).then(updateGate);
    });

    keyBox.appendChild(keyInput);
    keyBox.appendChild(saveBtn);

    const keyBtn = document.createElement("button");
    keyBtn.type = "button";
    keyBtn.textContent = "APIキーを変更する";
    keyBtn.style.cssText =
      "width:100%;margin-top:10px;padding:10px 20px;border:1px solid #d4d4d8;" +
      "border-radius:12px;cursor:pointer;background:#fff;color:#52525b;font-size:14px;" +
      (ready ? "" : "display:none;");
    keyBtn.addEventListener("click", () => {
      keyBox.style.display = "";
      keyBtn.style.display = "none";
    });

    card.appendChild(title);
    card.appendChild(body);
    card.appendChild(btn);
    card.appendChild(keyBox);
    card.appendChild(keyBtn);
    overlay.appendChild(card);
    (uiRoot() || document.body).appendChild(overlay);
    log("開始ポップアップを表示しました");
  }

  function maybeShowStartPopup() {
    if (!document.body) return;
    if (!isNaviScreen()) return; // 問題の画面などでは出さない（文章を隠さない）

    // APIキーが未設定のうちは、条件を一切かけずに必ず出す。
    // 「一度出した」印（sessionStorage）で止めると、印だけ付いて本体が出なかった
    // 場合に、タブを更新しても二度と出てこなくなる（印はリロードで消えない）。
    if (!apiKey) {
      showStartPopup();
      return;
    }

    // ここから下は「動いています」のお知らせなので、1タブにつき1回でよい。
    // ★ 「出した」印は、実際に出す直前に付けること。
    //   先に印を付けてからログイン画面で見送ると、一度も出ないまま印だけ残り、
    //   そのタブでは二度と出なくなる（ログイン直後の画面遷移で起きていた）。
    try {
      if (sessionStorage.getItem(POPUP_SHOWN_KEY)) return;
    } catch {
      // sessionStorageが使えない環境では毎回の表示を避けるため出さない
      return;
    }
    if (isLoginScreen()) return;
    try {
      sessionStorage.setItem(POPUP_SHOWN_KEY, "1");
    } catch {
      return;
    }
    showStartPopup();
    // 「動いています」のお知らせは、押さなくても3秒で閉じる
    setTimeout(() => {
      const popup = document.getElementById("smm-start-popup");
      if (popup) popup.remove();
    }, 3000);
  }

  // ---- ホーム画面の「いまから記録を行います」カード（v2.3.0〜） ----
  // 画面すみの小さな帯だけでは、職員が「本当に記録できているか」を
  // 判断できず、記録が取れないまま学習が進んでしまった（2026-12-12）。
  // ログイン後の最初の画面（V000104）では、大きなカードで「いまから記録を行います」と
  // 出し、サーバーへ実際に問い合わせた結果（記録できる／できない、理由）を見せる。
  // それ以外の生徒の移動・ログインの画面は、上の小さな帯だけにする（v2.7.0〜）。
  // ★ カードは触れない（pointer-events:none）ので、サイト側の操作は邪魔しない。
  // ★ 四隅は覆わない（brain-program の強制終了が四隅の操作のため）。
  const HOME_CHECK_MS = 60000; // 帯やカードを出している間、この間隔で確かめ直す
  const home = { state: "idle", at: 0, status: 0, running: false };

  // ---- 画面の見分け ----
  // 文章を読む問題などは問題の番号の形が違い、「問題ではない画面」を引き算では
  // 決められない。そこで、出してよい画面のほうを指定する。
  function isHomeScreen() {
    return CONFIG.homeUrlPattern.test(location.href);
  }

  /** 生徒の移動・ログインの画面（ホーム画面を含む） */
  function isNaviScreen() {
    return CONFIG.naviUrlPattern.test(location.href) || isLoginScreen();
  }

  /** 初回と、一定時間ごとに、記録できるかを確かめる */
  function checkIfDue() {
    if (!apiKey || home.running) return;
    if (home.state !== "idle" && Date.now() - home.at <= HOME_CHECK_MS) return;
    if (home.state === "idle") home.state = "checking";
    runHomeCheck();
  }

  // ---- ホーム画面の表示は3秒で消す（v2.8.0〜） ----
  // 生徒の画面へのログインはホーム画面と同じURLから移るので、出したままにしない。
  // ★ 3秒は「記録できる」と確かめられてから数える。
  //   記録できないときは消さない（気づかないまま学習が始まるのを防ぐ）。
  // 生徒のボタンを押したあとは、大きなカードは出さず、上の小さな帯だけを出し続ける。
  const HOME_SHOW_MS = 3000;
  let homeOkAt = 0; // ホーム画面で「記録できます」を出し始めた時刻（0＝まだ）
  let homeTapped = false; // ホーム画面でボタンを押したか

  function recordingOk() {
    return !!apiKey && home.state === "ok" && pendingCount() === 0;
  }

  /** ホーム画面を離れたら忘れる。戻ってきたら、また3秒出す */
  function trackHomeVisit() {
    if (!isHomeScreen()) {
      homeOkAt = 0;
      homeTapped = false;
      return;
    }
    if (!homeOkAt && recordingOk()) {
      homeOkAt = Date.now();
      setTimeout(() => {
        paintIndicator();
        paintHomeCard();
      }, HOME_SHOW_MS);
    }
  }

  function homeExpired() {
    return !!homeOkAt && Date.now() - homeOkAt >= HOME_SHOW_MS && recordingOk();
  }

  // 一度でもサイトのボタンを押したら、そのタブでは小さな帯を消さない。
  // ★ 問題の画面はホーム画面と同じURLのことがある。「ホーム画面を離れたら忘れる」
  //   記憶で帯を消すと、問題をやっている最中に帯が消える。
  const USED_KEY = "smm-used";
  let memUsed = false;

  function markUsed() {
    memUsed = true;
    try {
      sessionStorage.setItem(USED_KEY, "1");
    } catch {
      /* 保存できない環境ではメモリ上の控えだけで続ける */
    }
  }

  function used() {
    try {
      return memUsed || sessionStorage.getItem(USED_KEY) === "1";
    } catch {
      return memUsed;
    }
  }

  /** ログインして最初のホーム画面で3秒たった（小さな帯を消す） */
  function homeHidden() {
    return isHomeScreen() && !used() && homeExpired();
  }

  // サイトのボタンを押したら、そこから上の小さな帯を出し続ける
  // （このスクリプトの表示と、ログイン画面の操作は除く）。
  // 端末によって届くイベントが違うことがあるので、複数を見ておく。
  const onTap = (e) => {
    for (let n = e.target; n; n = n.parentElement) {
      if (String(n.id || "").indexOf("smm-") === 0) return;
    }
    if (isLoginScreen()) return;
    markUsed();
    if (isHomeScreen()) homeTapped = true;
    paintIndicator();
    paintHomeCard();
  };
  ["pointerdown", "touchstart", "click"].forEach((ev) =>
    document.addEventListener(ev, onTap, true)
  );

  function runHomeCheck() {
    if (home.running) return;
    home.running = true;
    postOnce("/api/study/ping", {}).then((r) => {
      home.running = false;
      home.at = Date.now();
      home.status = (r && r.status) || 0;
      if (r && r.ok) home.state = "ok";
      else if (r && r.noKey) home.state = "nokey";
      else if (r && r.status === 401) home.state = "badkey";
      else if (r && r.timeout) home.state = "timeout";
      else if (r && r.status) home.state = "server";
      else home.state = "offline";
    });
  }

  function hhmm(t) {
    const d = new Date(t);
    return (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();
  }

  /** カードに出す内容を決める。tone: ok=緑 / wait=青 / ng=赤 / warn=橙 */
  function homeCardContent() {
    const pending = pendingCount();
    if (!apiKey) {
      return {
        tone: "warn",
        title: "⚠ 記録の せっていが ありません",
        detail: "APIキーが未設定です。上の帯を押して、職員がキーを入力してください。",
      };
    }
    if (home.state === "idle" || (home.state === "checking")) {
      return { tone: "wait", title: "📡 いまから 記録を おこないます", detail: "記録できるか 確認しています…" };
    }
    if (home.state === "ok" && pending === 0) {
      return {
        tone: "ok",
        title: "📡 いまから 記録を おこないます ✅",
        detail: "記録できます（通信・キー確認OK " + hhmm(home.at) + "）。このまま始めてください。",
      };
    }
    if (home.state === "ok") {
      return {
        tone: "ng",
        title: "⚠ 送れていない記録が あります",
        detail: "未送信 " + pending + "件。自動で送り直しています。消えない場合は職員を呼んでください。",
      };
    }
    const why = {
      badkey: "APIキーが違います（401）。職員がキーを入れ直してください。",
      timeout: "サーバーから返事がありません。通信が混んでいます。",
      server: "サーバーの不調です（コード " + home.status + "）。職員に伝えてください。",
      offline: "通信できません。Wi-Fiを確認してください。",
    };
    return {
      tone: "ng",
      title: "⚠ いま 記録できません",
      detail: (why[home.state] || "原因不明です。") + "（" + hhmm(home.at) + "に確認）",
    };
  }

  const HOME_TONE_BG = {
    ok: "rgba(5,150,105,.97)",
    wait: "rgba(37,99,235,.97)",
    ng: "rgba(220,38,38,.97)",
    warn: "rgba(217,119,6,.97)",
  };

  function paintHomeCard() {
    const existing = document.getElementById("smm-home-card");
    trackHomeVisit();
    if (!isHomeScreen() || homeTapped || homeExpired()) {
      if (existing) existing.remove();
      return;
    }
    const root = uiRoot();
    if (!root) return;

    checkIfDue();

    let el = existing;
    if (!el) {
      el = document.createElement("div");
      el.id = "smm-home-card";
      const side = CORNER_PX + 16;
      el.style.cssText =
        "position:fixed;top:34px;left:50%;transform:translateX(-50%);" +
        "z-index:2147483646;width:min(560px,calc(100vw - " + side * 2 + "px));" +
        "box-sizing:border-box;padding:12px 18px;border-radius:16px;color:#fff;" +
        "text-align:center;font:400 14px/1.6 sans-serif;" +
        "box-shadow:0 4px 18px rgba(0,0,0,.4);" +
        "pointer-events:none;user-select:none;";
      const t = document.createElement("div");
      t.style.cssText = "font-size:22px;font-weight:700;";
      const d = document.createElement("div");
      d.style.cssText = "font-size:14px;margin-top:2px;";
      el.appendChild(t);
      el.appendChild(d);
      el.__t = t;
      el.__d = d;
    }
    // 全画面の出入りで置き場所が変わるので、毎回いまの置き場所へ付け替える
    if (el.parentElement !== root) root.appendChild(el);

    const c = homeCardContent();
    if (el.__t.textContent !== c.title) el.__t.textContent = c.title;
    if (el.__d.textContent !== c.detail) el.__d.textContent = c.detail;
    const bg = HOME_TONE_BG[c.tone];
    if (el.__bg !== bg) {
      el.__bg = bg;
      el.style.background = bg;
    }
  }

  // ---- ページからの読み取り ----
  function getParams() {
    const p = new URLSearchParams(location.search);
    return {
      studentId: p.get("studentId") || "",
      roomId: p.get("roomId") || "",
      categoryId: p.get("categoryId") || "",
      trainingId: p.get("trainingId") || "",
    };
  }

  function textOf(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function allLabelTexts() {
    return [...document.querySelectorAll("label")].map(textOf).filter(Boolean);
  }

  // ---- 結果画面からの抽出 ----
  function extractResult() {
    const labels = allLabelTexts();
    const joined = labels.join(" | ");
    const params = getParams();

    // 点数（例：「181ポイント」）— 累計(8866)などと混同しないよう "○○ポイント" 単体を拾う
    let score = null;
    for (const t of labels) {
      const m = t.match(/^(\d+)\s*ポイント$/);
      if (m) {
        score = m[1];
        break;
      }
    }
    const pick = (re) => {
      for (const t of labels) {
        const m = t.match(re);
        if (m) return m[1];
      }
      return null;
    };
    const average = pick(/平均点\s*(\d+)/);
    const max = pick(/最高点\s*(\d+)/);

    // 累計：「累計」ラベルの近くにある数字
    let cumulative = null;
    const idx = labels.findIndex((t) => /累計/.test(t));
    if (idx >= 0) {
      for (let i = idx; i < labels.length && i < idx + 6; i++) {
        const m = labels[i].match(/^(\d{2,})$/);
        if (m) {
          cumulative = m[1];
          break;
        }
      }
    }

    // タイトル
    let title = null;
    const tEl = document.querySelector('[height="blackBoardTitle"] label');
    if (tEl) title = textOf(tEl);
    if (!title && params.categoryId) title = `カテゴリ${params.categoryId}-${params.trainingId}`;

    // 生徒名（「○○さん」）
    let studentName = labels.find((t) => /さん$/.test(t)) || null;
    if (studentName) studentName = studentName.replace(/さん$/, "").trim();

    // 実施日（「8 月 5 日」→「8月5日」）
    let date = null;
    const dm = joined.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (dm) date = `${dm[1]}月${dm[2]}日`;

    return {
      studentId: params.studentId,
      roomId: params.roomId,
      studentName,
      title,
      score,
      average,
      max,
      cumulative,
      date,
    };
  }

  // 同じ画面を何度も送らないための「直前に送った内容」。
  // ★ これは画面を離れたら必ず捨てること。
  //   捨てないと「直前と同じ教材・同じ点数」の回が送信されず、まるごと欠ける。
  //   実際、8問やったのに7問しか残らない生徒が出た（点数がたまたま揃ったため）。
  let lastStartSig = "";
  let lastFinishSig = "";
  /** 結果画面を1回見ているあいだ共通の番号。離れたら空にする。 */
  let finishEventId = "";
  let finishSeq = 0;
  /** いま出ている結果を送信中かどうか */
  let finishInFlight = false;
  /** 点数が見えない状態が何回続いたか */
  let awayCount = 0;
  /** これだけ続けて見えなければ「離れた」とみなす（一瞬の再描画で誤判定しないため） */
  const AWAY_NEEDED = 3;

  /** 1回の検知ごとに固有の番号。送り直しでは同じ番号、別の回では別の番号になる。 */
  function newEventId() {
    return (
      Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)
    );
  }

  /**
   * その日の通し番号。診断用で、重複判定には使わない。
   * 「7件届いているが番号が1〜7」なら検知自体が7回、
   * 「1,2,3,5,6,7,8」なら4回目が送信で失われた、と切り分けられる。
   */
  function nextSeq() {
    const d = new Date();
    const key =
      "smm-seq-" + d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    let n = 0;
    try {
      n = parseInt(GM_getValue(key, "0"), 10) || 0;
      GM_setValue(key, String(n + 1));
    } catch {
      /* 保存できない環境では 0 のまま */
    }
    return n + 1;
  }

  function handleStart() {
    if (!CONFIG.startUrlPattern.test(location.href)) {
      lastStartSig = ""; // 問題画面を離れたら記憶を捨てる（上と同じ理由）
      noidStartAt = 0;
      return;
    }
    const params = getParams();
    if (!params.studentId) {
      // 問題画面なのに生徒の番号が読めない。記録できないので、続くようなら画面を止める
      if (!noidStartAt) noidStartAt = Date.now();
      return;
    }
    noidStartAt = 0;
    const title = params.categoryId
      ? `カテゴリ${params.categoryId}-${params.trainingId}`
      : null;
    const sig = `${params.studentId}|${location.pathname}|${params.categoryId}|${params.trainingId}`;
    if (sig === lastStartSig) return;
    lastStartSig = sig;

    const payload = {
      studentId: params.studentId,
      roomId: params.roomId,
      title,
      startTime: new Date().toISOString(),
      eventId: newEventId(),
    };
    log("開始を送信", payload);
    post("/api/study/start", payload).then((r) => {
      // 開始の送信は何も出さない（問題の文章を隠さない）。失敗は保存して送り直す
      log("開始の送信結果", r && r.ok);
    });
  }

  function handleFinish() {
    const onResultScreen =
      CONFIG.resultUrlPattern.test(location.href) ||
      /(\d+)\s*ポイント/.test(document.body.innerText || "");
    const data = onResultScreen ? extractResult() : null;
    const hasScore = !!(data && data.score);

    // 「点数が見えない状態」が続いたら、結果画面を離れたとみなす。
    //
    // ★ URLだけで判断してはいけない。このサイトは画面が変わってもURLが
    //   結果画面のままのことがあり、それだと「離れた」と判定できず、
    //   次の回が前回と同じ点数だったときに送信されない（8問が7問になる）。
    // ★ 1回でも見えなくなったら離れた、としてもいけない。再描画の一瞬で
    //   そうなることがあり、同じ回が二重に送られる（8問が9問になる）。
    //   連続して数回見えないことを確かめる。
    if (!hasScore) {
      awayCount += 1;
      if (awayCount >= AWAY_NEEDED) {
        lastFinishSig = "";
        finishEventId = "";
        noidFinishAt = 0;
      }
      return;
    }
    awayCount = 0;

    // 結果は出ているのに生徒の番号が読めない。送ってもサーバーに断られて捨てられる
    // （以前は、そのまま送って黙って失われていた）。送らずに、続くなら画面を止める
    if (!data.studentId) {
      if (!noidFinishAt) noidFinishAt = Date.now();
      log("結果画面で生徒の番号が読めません", location.href);
      return;
    }
    noidFinishAt = 0;

    const sig = `${data.studentId}|${data.title}|${data.score}|${data.date}`;
    if (sig === lastFinishSig) return;
    lastFinishSig = sig;

    // 固有の番号は「結果画面を1回見ているあいだ」で共通にする。
    // 点数が描画途中で変わって2回送られても、同じ番号なので1件にまとまり、
    // 最後に送った（確定した）値が残る。次の回は番号が変わるので別件になる。
    if (!finishEventId) {
      finishEventId = newEventId();
      finishSeq = nextSeq();
    }
    data.eventId = finishEventId;
    data.seq = finishSeq;

    log("結果を送信", data);
    finishInFlight = true;
    post("/api/study/finish", data).then(() => {
      if (sig === lastFinishSig) finishInFlight = false;
      paintIndicator();
    });
    paintIndicator();
  }

  function handleAll() {
    handleStart();
    handleFinish();
  }

  // URL変化の監視（SPA対応）
  let lastUrl = location.href;
  setInterval(() => {
    paintIndicator(); // 消えないように毎回確保しつつ、未送信の件数も反映
    paintHomeCard(); // ホーム画面では「いまから記録を行います」を大きく出す
    flush(); // 溜まっているぶんの再送（内側で間隔を見ている）
    // 画面が動き続けると下の DOM 監視が呼ばれず、結果画面を離れたことに気づけなくて
    // 次の結果が前の結果を上書きする。ここでも必ず定期的に読み取る
    handleAll();
    updateGate(); // 送れない状態が続いていれば画面を止める／直れば自動で消す
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      log("画面遷移:", location.href);
      // 遷移直後はデータ未描画のことがあるので、少し待って再判定
      setTimeout(handleAll, 300);
      // ログイン画面から生徒選択画面に移るのもこのタイミング
      setTimeout(maybeShowStartPopup, 400);
    }
  }, 700);
  window.addEventListener("popstate", () => setTimeout(handleAll, 300));

  // 全画面の出入りに追従して、帯とポップアップを今の置き場所へ移す
  ["fullscreenchange", "webkitfullscreenchange"].forEach((ev) =>
    document.addEventListener(ev, () => {
      paintIndicator();
      paintHomeCard();
      updateGate();
      const popup = document.getElementById("smm-start-popup");
      const root = uiRoot();
      if (popup && root && popup.parentElement !== root) root.appendChild(popup);
    })
  );

  // DOM変化の監視（結果データは非同期に描画されるため）
  let moTimer = null;
  const mo = new MutationObserver(() => {
    if (moTimer) clearTimeout(moTimer);
    moTimer = setTimeout(handleAll, 400);
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });

  // 帯はこの後 700ms ごとにも描き直すが、待たずにすぐ出す
  paintIndicator();
  paintHomeCard();
  suppressLongPressMenu();

  // キーが未設定のうちは、1回だけブラウザ標準のダイアログでも知らせる。
  // 全画面表示中はページ内に描いたものが一切見えないため、動いているのに
  // 「何も出ない＝動いていない」と誤解される。ダイアログは全画面でも出る。
  // キーを入れてしまえば二度と出ない。
  let noticeShown = false;
  function notifyUnconfigured() {
    if (noticeShown || apiKey) return;
    noticeShown = true;
    try {
      alert(
        "学習記録ブリッジ v" +
          VERSION +
          " は動いています。\n\n" +
          "画面上部の帯を押して、APIキーを入力してください。\n" +
          "帯が見当たらないときは、全画面表示を一度解除してください。"
      );
    } catch {
      // ダイアログが抑制される環境では何もしない
    }
  }
  setTimeout(notifyUnconfigured, 2500);

  // 初回。出すかどうかの判断は maybeShowStartPopup に任せる。
  // ここで isLoginScreen() を見て打ち切ると、APIキーが未設定のときに
  // 「キーを入力する場所」へたどり着けなくなる（実際そうなっていた）。
  // キー設定済みのときだけ、ログイン画面で邪魔しないよう見送る。
  setTimeout(() => {
    if (apiKey && isLoginScreen()) return;
    setTimeout(() => {
      if (apiKey && isLoginScreen()) return;
      maybeShowStartPopup();
    }, 1200);
  }, 1500);

  log("起動しました。URL:", location.href);
})();
