// ==UserScript==
// @name         支援教材 学習記録ブリッジ（旧ブラウザ対応版）
// @namespace    support-material-manager
// @version      2.8.2
// @description  brain-program の学習開始・結果を支援教材管理アプリへ自動送信します（拡張機能版と同じ動き）。
// @author       支援教材管理アプリ
// @match        *://*/*
// @include      *
// @connect      support-material-manager.vercel.app
// @updateURL    https://support-material-manager.vercel.app/support-material-bridge.es5.user.js
// @downloadURL  https://support-material-manager.vercel.app/support-material-bridge.es5.user.js
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==

"use strict";
(function() {
  "use strict";
  const VERSION = "2.8.2";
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
    const style = document.createElement("style");
    style.textContent = "body,body *{-webkit-touch-callout:none!important;}input,textarea,[contenteditable]{-webkit-touch-callout:default!important;-webkit-user-select:text!important;user-select:text!important;}";
    (document.head || document.documentElement).appendChild(style);
  }
  const KIOSK_STORE = "smm-kiosk";
  const ALLOW_HOST = /brain-program|support-material-manager\.vercel\.app/i;
  function kioskOn() {
    try {
      return GM_getValue(KIOSK_STORE, "0") === "1";
    } catch (e) {
      return false;
    }
  }
  try {
    GM_registerMenuCommand(
      (kioskOn() ? "\u25A0 " : "\u25A1 ") + "\u5B66\u7FD2\u5C02\u7528\u30E2\u30FC\u30C9\uFF08\u4ED6\u30B5\u30A4\u30C8\u3092\u958B\u304B\u305B\u306A\u3044\uFF09",
      () => {
        const next = !kioskOn();
        try {
          GM_setValue(KIOSK_STORE, next ? "1" : "0");
        } catch (e) {
        }
        alert("\u5B66\u7FD2\u5C02\u7528\u30E2\u30FC\u30C9\u3092 " + (next ? "ON" : "OFF") + " \u306B\u3057\u307E\u3057\u305F\u3002");
        location.reload();
      }
    );
  } catch (e) {
  }
  function showBlockedScreen() {
    const draw = () => {
      const root = document.body || document.documentElement;
      if (!root) return setTimeout(draw, 200);
      if (document.getElementById("smm-blocked")) return;
      try {
        window.stop();
      } catch (e) {
      }
      const o = document.createElement("div");
      o.id = "smm-blocked";
      o.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#0f172a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;text-align:center;font:400 18px/1.7 sans-serif;";
      const t = document.createElement("div");
      t.textContent = "\u3053\u306E\u30BF\u30D6\u30EC\u30C3\u30C8\u306F\u5B66\u7FD2\u5C02\u7528\u3067\u3059";
      t.style.cssText = "font-size:26px;font-weight:700;";
      const m = document.createElement("div");
      m.textContent = "\u3053\u306E\u30DA\u30FC\u30B8\u306F\u958B\u3051\u307E\u305B\u3093\u3002\u4E0B\u306E\u30DC\u30BF\u30F3\u304B\u3089\u5B66\u7FD2\u306B\u623B\u3063\u3066\u304F\u3060\u3055\u3044\u3002";
      m.style.cssText = "font-size:17px;color:#cbd5e1;";
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "\u5B66\u7FD2\u306B\u623B\u308B";
      b.style.cssText = "padding:16px 28px;border:0;border-radius:14px;cursor:pointer;background:#059669;color:#fff;font-size:20px;font-weight:700;";
      b.addEventListener("click", () => {
        location.href = "https://www.brain-program-001.com:3000/";
      });
      const note = document.createElement("div");
      note.textContent = "\u8077\u54E1\u306E\u65B9\u3078\uFF1A\u89E3\u9664\u306F Tampermonkey \u306E\u30E1\u30CB\u30E5\u30FC \u2192\u300C\u5B66\u7FD2\u5C02\u7528\u30E2\u30FC\u30C9\u300D\u304B\u3089\u884C\u3048\u307E\u3059\u3002";
      note.style.cssText = "font-size:12px;color:#64748b;margin-top:8px;";
      o.appendChild(t);
      o.appendChild(m);
      o.appendChild(b);
      o.appendChild(note);
      root.appendChild(o);
    };
    draw();
    setInterval(draw, 700);
  }
  if (kioskOn() && !ALLOW_HOST.test(location.hostname)) {
    showBlockedScreen();
    return;
  }
  const DIAG = /smmtest/i.test(location.hash);
  const IS_TARGET = /brain-program/i.test(location.hostname);
  if (!IS_TARGET && !DIAG) return;
  if (DIAG) showDiagBanner();
  if (!IS_TARGET) return;
  var SMM_OWNER_ATTR = "data-smm-bridge-owner";
  var smmOwner = document.documentElement.getAttribute(SMM_OWNER_ATTR);
  if (smmOwner) {
    console.log(
      "[\u5B66\u7FD2\u8A18\u9332\u30D6\u30EA\u30C3\u30B8] \u65E2\u306B " + smmOwner + " \u304C\u52D5\u3044\u3066\u3044\u308B\u305F\u3081\u3001\u3053\u3061\u3089\u306F\u505C\u6B62\u3057\u307E\u3059"
    );
    return;
  }
  document.documentElement.setAttribute(SMM_OWNER_ATTR, "\u30E6\u30FC\u30B6\u30FC\u30B9\u30AF\u30EA\u30D7\u30C8");
  function showDiagBanner() {
    const draw = () => {
      const root = document.fullscreenElement || document.body;
      if (!root) return setTimeout(draw, 300);
      let d = document.getElementById("smm-diag");
      if (!d) {
        d = document.createElement("div");
        d.id = "smm-diag";
        d.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#2563eb;color:#fff;font:700 13px/1.6 sans-serif;padding:8px;text-align:center;";
      }
      if (d.parentElement !== root) root.appendChild(d);
      d.textContent = "\u2705 \u52D5\u4F5C\u78BA\u8A8D v" + VERSION + " \uFF0F host=" + location.hostname + " \uFF0F \u8A18\u9332\u5BFE\u8C61=" + (IS_TARGET ? "\u306F\u3044" : "\u3044\u3044\u3048");
    };
    draw();
    setInterval(draw, 1e3);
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
    debug: true
  };
  function log(...a) {
    if (CONFIG.debug) console.log("[\u5B66\u7FD2\u8A18\u9332\u30D6\u30EA\u30C3\u30B8]", ...a);
  }
  const KEY_STORE = "smm-api-key";
  function storedKey() {
    try {
      return GM_getValue(KEY_STORE, "") || "";
    } catch (e) {
      return "";
    }
  }
  function saveKey(k) {
    try {
      GM_setValue(KEY_STORE, k);
    } catch (e) {
    }
  }
  let apiKey = storedKey();
  try {
    GM_registerMenuCommand("API\u30AD\u30FC\u3092\u5165\u529B\u30FB\u5909\u66F4\u3059\u308B", () => {
      try {
        sessionStorage.removeItem(POPUP_SHOWN_KEY);
      } catch (e) {
      }
      showStartPopup();
    });
  } catch (e) {
  }
  function postOnceRaw(path, data) {
    if (!apiKey) {
      log("API\u30AD\u30FC\u304C\u672A\u8A2D\u5B9A\u306E\u305F\u3081\u9001\u4FE1\u3057\u307E\u305B\u3093");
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
            log("POST\u5931\u6557", path, e);
            resolve({ ok: false });
          }
        });
      });
    }
    return fetch(url, { method: "POST", headers, body }).then((res) => {
      log("POST", path, res.status);
      return { ok: res.ok, status: res.status };
    }).catch((e) => {
      log("POST\u5931\u6557", path, e);
      return { ok: false };
    });
  }
  const POST_TIMEOUT_MS = 15e3;
  function postOnce(path, data) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        log("POST\u304C\u6642\u9593\u5207\u308C", path);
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
  const QUEUE_STORE = "smm-pending";
  const MAX_QUEUE = 300;
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1e3;
  const RETRY_INTERVAL_MS = 1e4;
  const MAX_CONSECUTIVE_FAIL = 3;
  const GATE_AFTER_MS = 6e4;
  const NOID_AFTER_MS = 5e3;
  const RELEASE_HOLD_MS = 2e3;
  const SNOOZE_MS = 10 * 60 * 1e3;
  const CORNER_PX = 96;
  const REJECT_STORE = "smm-rejected";
  const SNOOZE_STORE = "smm-gate-snooze";
  const MAX_REJECTED = 50;
  function loadQueue() {
    try {
      const q = JSON.parse(GM_getValue(QUEUE_STORE, "[]"));
      return Array.isArray(q) ? q : [];
    } catch (e) {
      return [];
    }
  }
  function saveQueue(q) {
    try {
      GM_setValue(QUEUE_STORE, JSON.stringify(q.slice(-MAX_QUEUE)));
    } catch (e) {
    }
  }
  function pendingCount() {
    return loadQueue().length;
  }
  function isPermanentFailure(status) {
    return status === 400 || status === 404 || status === 413 || status === 422;
  }
  let flushing = false;
  let flushStartedAt = 0;
  let lastFlushAt = 0;
  const FLUSH_STALE_MS = 9e4;
  function flush(force) {
    const now = Date.now();
    if (flushing && now - flushStartedAt > FLUSH_STALE_MS) {
      log("\u518D\u9001\u51E6\u7406\u304C\u56FA\u307E\u3063\u3066\u3044\u305F\u305F\u3081\u89E3\u9664\u3057\u307E\u3059");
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
    log("\u518D\u9001\u3092\u8A66\u307F\u307E\u3059\u3002\u672A\u9001\u4FE1", q.length, "\u4EF6");
    const keep = [];
    let consecutiveFail = 0;
    let i = 0;
    function step() {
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
          log("\u518D\u9001\u3057\u3066\u3082\u76F4\u3089\u306A\u3044\u305F\u3081\u3001\u9001\u308A\u76F4\u3057\u306E\u5BFE\u8C61\u304B\u3089\u5916\u3057\u307E\u3059", item, r);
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
        if (keep.length === 0) log("\u672A\u9001\u4FE1\u306F\u3059\u3079\u3066\u9001\u4FE1\u3067\u304D\u307E\u3057\u305F");
        paintIndicator();
        updateGate();
      },
      () => {
        flushing = false;
      }
    );
  }
  function post(path, data) {
    return postOnce(path, data).then((r) => {
      if (r.ok) {
        flush(true);
        return r;
      }
      if (r.status && isPermanentFailure(r.status)) {
        addRejected(path, data, r.status, Date.now());
        updateGate();
        return r;
      }
      const q = loadQueue();
      q.push({ path, data, at: Date.now(), tries: 0 });
      saveQueue(q);
      log("\u672A\u9001\u4FE1\u3068\u3057\u3066\u4FDD\u5B58\u3057\u307E\u3057\u305F\u3002\u672A\u9001\u4FE1", Math.min(q.length, MAX_QUEUE), "\u4EF6");
      paintIndicator();
      return r;
    });
  }
  function loadRejected() {
    try {
      const q = JSON.parse(GM_getValue(REJECT_STORE, "[]"));
      return Array.isArray(q) ? q : [];
    } catch (e) {
      return [];
    }
  }
  function saveRejected(q) {
    try {
      GM_setValue(REJECT_STORE, JSON.stringify(q.slice(-MAX_REJECTED)));
    } catch (e) {
    }
  }
  function addRejected(path, data, status, at) {
    const q = loadRejected();
    const stale = Date.now() - at > 12 * 60 * 60 * 1e3;
    q.push({ path, data, status, at, ack: stale });
    saveRejected(q);
  }
  function uiRoot() {
    return document.fullscreenElement || document.webkitFullscreenElement || document.body;
  }
  function ensureIndicator() {
    const root = uiRoot();
    if (!root) return null;
    let el = document.getElementById("smm-rec-indicator");
    if (!el) {
      el = document.createElement("div");
      el.id = "smm-rec-indicator";
      el.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;background:rgba(16,185,129,.95);color:#fff;font:700 12px/1.9 sans-serif;padding:0 12px;border-radius:0 0 10px 10px;max-width:56vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 1px 6px rgba(0,0,0,.35);pointer-events:none;user-select:none;";
      el.textContent = "\u{1F4E1} \u8A18\u9332\u4E2D v" + VERSION;
    }
    if (el.parentElement !== root) root.appendChild(el);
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
  function resultStatus() {
    if (!CONFIG.resultUrlPattern.test(location.href)) return null;
    if (lastFinishSig === "" || awayCount > 0) return null;
    const mine = (x) => x.data && x.data.eventId === finishEventId;
    if (loadRejected().some(mine)) return "rejected";
    if (finishInFlight) return "sending";
    if (loadQueue().some(mine)) return "waiting";
    return "ok";
  }
  const RESULT_LOOK = {
    ok: ["\u2713 \u9001\u4FE1\u3067\u304D\u307E\u3057\u305F", "rgba(5,150,105,.97)"],
    sending: ["\u2026 \u9001\u4FE1\u3057\u3066\u3044\u307E\u3059", "rgba(37,99,235,.97)"],
    waiting: ["\u26A0 \u307E\u3060\u9001\u308C\u3066\u3044\u307E\u305B\u3093\uFF08\u81EA\u52D5\u3067\u9001\u308A\u76F4\u3057\u307E\u3059\uFF09", "rgba(220,38,38,.97)"],
    rejected: ["\u26A0 \u9001\u4FE1\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\uFF08\u5148\u751F\u3092\u547C\u3093\u3067\u304F\u3060\u3055\u3044\uFF09", "rgba(220,38,38,.97)"]
  };
  function paintIndicator() {
    const el = ensureIndicator();
    if (!el) return;
    const result = resultStatus();
    const navi = isNaviScreen();
    trackHomeVisit();
    checkIfDue();
    el.style.display = result || !homeHidden() ? "" : "none";
    el.style.fontSize = result ? "16px" : "12px";
    el.style.maxWidth = result ? "calc(100vw - 224px)" : "56vw";
    el.style.whiteSpace = result ? "normal" : "nowrap";
    const pending = pendingCount();
    if (result) {
      el.textContent = RESULT_LOOK[result][0];
      el.style.background = RESULT_LOOK[result][1];
    } else if (!apiKey) {
      el.textContent = "\u26A0 API\u30AD\u30FC\u672A\u8A2D\u5B9A \uFF0D \u3053\u3053\u3092\u62BC\u3057\u3066\u5165\u529B";
      el.style.background = "rgba(217,119,6,.95)";
    } else if (pending > 0) {
      el.textContent = "\u26A0 \u672A\u9001\u4FE1 " + pending + "\u4EF6\uFF08\u81EA\u52D5\u3067\u9001\u308A\u76F4\u3057\u307E\u3059\uFF09";
      el.style.background = "rgba(220,38,38,.95)";
    } else if (home.state === "ok") {
      el.textContent = "\u{1F4E1} \u8A18\u9332\u3067\u304D\u307E\u3059" + (navi ? " v" + VERSION : "");
      el.style.background = "rgba(16,185,129,.95)";
    } else if (home.state === "idle" || home.state === "checking") {
      el.textContent = "\u{1F4E1} \u8A18\u9332\u3067\u304D\u308B\u304B\u78BA\u8A8D\u4E2D\u2026 v" + VERSION;
      el.style.background = "rgba(37,99,235,.95)";
    } else {
      el.textContent = "\u26A0 \u3044\u307E \u8A18\u9332\u3067\u304D\u307E\u305B\u3093\uFF08\u5148\u751F\u3092\u547C\u3093\u3067\u304F\u3060\u3055\u3044\uFF09";
      el.style.background = "rgba(220,38,38,.95)";
    }
  }
  let noidStartAt = 0;
  let noidFinishAt = 0;
  let memSnooze = 0;
  let gateTicks = 0;
  const GATE_CONFIRM_TICKS = 4;
  function snoozeUntil() {
    let saved = 0;
    try {
      saved = parseInt(GM_getValue(SNOOZE_STORE, "0"), 10) || 0;
    } catch (e) {
    }
    return Math.max(saved, memSnooze);
  }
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
    if (noidStartAt && now - noidStartAt >= NOID_AFTER_MS || noidFinishAt && now - noidFinishAt >= NOID_AFTER_MS) {
      return { kind: "noid", count: 0 };
    }
    return null;
  }
  const GATE_TEXT = {
    send: {
      msg: "\u3064\u3046\u3057\u3093\u304C \u3067\u304D\u3066\u3044\u307E\u305B\u3093\u3002\u3064\u306A\u304C\u308B\u3068 \u3058\u3069\u3046\u3067 \u306A\u304A\u308A\u307E\u3059\u3002",
      detail: (g) => "\u672A\u9001\u4FE1 " + g.count + "\u4EF6\u3002\u81EA\u52D5\u3067\u9001\u308A\u76F4\u3057\u3066\u3044\u307E\u3059\u3002"
    },
    nokey: {
      msg: "\u304D\u308D\u304F\u306E \u305B\u3063\u3066\u3044\u304C \u304A\u308F\u3063\u3066\u3044\u307E\u305B\u3093\u3002",
      detail: (g) => "API\u30AD\u30FC\u304C\u672A\u8A2D\u5B9A\u3067\u3059\uFF08\u672A\u9001\u4FE1 " + g.count + "\u4EF6\uFF09\u3002\u8077\u54E1\u304C\u30AD\u30FC\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    },
    rejected: {
      msg: "\u304D\u308D\u304F\u304C \u3046\u3051\u3064\u3051\u3089\u308C\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
      detail: (g) => "\u30B5\u30FC\u30D0\u30FC\u306B\u8A18\u9332\u3092\u65AD\u3089\u308C\u307E\u3057\u305F\uFF08" + g.count + "\u4EF6\uFF09\u3002\u8077\u54E1\u304C\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    },
    noid: {
      msg: "\u305B\u3044\u3068\u306E \u3070\u3093\u3054\u3046\u304C \u3088\u307F\u3068\u308C\u307E\u305B\u3093\u3002",
      detail: () => "\u751F\u5F92\u306E\u756A\u53F7\u304C\u753B\u9762\u304B\u3089\u8AAD\u307F\u53D6\u308C\u306A\u3044\u305F\u3081\u3001\u8A18\u9332\u3067\u304D\u307E\u305B\u3093\u3002\u8077\u54E1\u304C\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    }
  };
  function crossClip() {
    const c = CORNER_PX + "px";
    const r = "calc(100% - " + c + ")";
    return "polygon(" + [
      c + " 0",
      r + " 0",
      r + " " + c,
      "100% " + c,
      "100% " + r,
      r + " " + r,
      r + " 100%",
      c + " 100%",
      c + " " + r,
      "0 " + r,
      "0 " + c,
      c + " " + c
    ].join(",") + ")";
  }
  function releaseGate() {
    memSnooze = Date.now() + SNOOZE_MS;
    try {
      GM_setValue(SNOOZE_STORE, String(memSnooze));
    } catch (e) {
    }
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
    o.style.cssText = "position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:rgba(15,23,42,.96);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px " + (CORNER_PX + 16) + "px;text-align:center;font:400 18px/1.7 sans-serif;touch-action:none;-webkit-clip-path:" + clip + ";clip-path:" + clip + ";";
    const title = document.createElement("div");
    title.textContent = "\u26A0 \u9001\u4FE1\u3067\u304D\u307E\u305B\u3093";
    title.style.cssText = "font-size:30px;font-weight:700;color:#fca5a5;";
    const msg = document.createElement("div");
    msg.style.cssText = "font-size:22px;font-weight:700;";
    const help = document.createElement("div");
    help.textContent = "\u305B\u3093\u305B\u3044\u3092 \u3088\u3093\u3067\u304F\u3060\u3055\u3044";
    help.style.cssText = "font-size:22px;color:#fde68a;font-weight:700;";
    const detail = document.createElement("div");
    detail.style.cssText = "font-size:14px;color:#cbd5e1;";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "\u3044\u307E \u304A\u304F\u308A\u306A\u304A\u3059";
    retry.style.cssText = "padding:14px 28px;border:0;border-radius:14px;cursor:pointer;background:#059669;color:#fff;font-size:20px;font-weight:700;";
    retry.addEventListener("click", () => {
      detail.textContent = "\u9001\u4FE1\u3057\u3066\u3044\u307E\u3059\u2026";
      flush(true).then(updateGate);
    });
    const keyBtn = document.createElement("button");
    keyBtn.type = "button";
    keyBtn.textContent = "API\u30AD\u30FC\u3092\u5165\u529B\u3059\u308B\uFF08\u8077\u54E1\u7528\uFF09";
    keyBtn.style.cssText = "padding:10px 16px;border:1px solid #64748b;border-radius:10px;background:transparent;color:#cbd5e1;font-size:14px;cursor:pointer;";
    keyBtn.addEventListener("click", () => {
      try {
        sessionStorage.removeItem(POPUP_SHOWN_KEY);
      } catch (e) {
      }
      showStartPopup();
    });
    const rel = document.createElement("button");
    rel.type = "button";
    const relLabel = "\u8077\u54E1\u7528\uFF1A2\u79D2\u9577\u62BC\u3057\u3067\u89E3\u9664\uFF0810\u5206\u9593\u306F\u6B62\u3081\u307E\u305B\u3093\uFF09";
    rel.textContent = relLabel;
    rel.style.cssText = "margin-top:10px;padding:10px 16px;border:1px solid #64748b;border-radius:10px;background:transparent;color:#94a3b8;font-size:13px;cursor:pointer;-webkit-user-select:none;user-select:none;";
    let holdTimer = null;
    const startHold = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      rel.textContent = "\u305D\u306E\u307E\u307E\u62BC\u3057\u7D9A\u3051\u3066\u304F\u3060\u3055\u3044\u2026";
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
    ["touchend", "touchcancel", "mouseup", "mouseleave"].forEach(
      (ev) => rel.addEventListener(ev, cancelHold)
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
    if (o.parentElement !== root) root.appendChild(o);
    const t = GATE_TEXT[g.kind];
    if (o.__msg.textContent !== t.msg) o.__msg.textContent = t.msg;
    if (o.__kind !== g.kind || o.__count !== g.count) {
      o.__detail.textContent = t.detail(g);
      o.__kind = g.kind;
      o.__count = g.count;
    }
    o.__retry.style.display = g.kind === "send" ? "" : "none";
    o.__keyBtn.style.display = g.kind === "nokey" ? "" : "none";
    if (!existing) log("\u9001\u308C\u306A\u3044\u305F\u3081\u3001\u753B\u9762\u3092\u6B62\u3081\u307E\u3057\u305F:", g.kind);
  }
  const POPUP_SHOWN_KEY = "smm-start-popup-shown";
  function isLoginScreen() {
    return !!document.querySelector('input[type="password"]');
  }
  function showStartPopup() {
    if (document.getElementById("smm-start-popup")) return;
    const overlay = document.createElement("div");
    overlay.id = "smm-start-popup";
    overlay.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45);font:400 16px/1.6 sans-serif;";
    const card = document.createElement("div");
    card.style.cssText = "background:#fff;border-radius:16px;padding:28px 24px;max-width:420px;width:100%;box-shadow:0 8px 32px rgba(0,0,0,.35);text-align:center;color:#18181b;";
    const title = document.createElement("div");
    const ready = !!apiKey;
    title.textContent = ready ? "\u{1F4E1} \u5B66\u7FD2\u8A18\u9332\u30D6\u30EA\u30C3\u30B8 ON" : "\u26A0 API\u30AD\u30FC\u304C\u672A\u8A2D\u5B9A\u3067\u3059";
    title.style.cssText = "font-size:22px;font-weight:700;margin-bottom:12px;color:" + (ready ? "#059669" : "#d97706") + ";";
    const body = document.createElement("div");
    body.textContent = ready ? "\u5B66\u7FD2\u306E\u958B\u59CB\u3068\u7D50\u679C\u306F\u3001\u652F\u63F4\u6559\u6750\u7BA1\u7406\u30A2\u30D7\u30EA\u3078\u81EA\u52D5\u3067\u8A18\u9332\u3055\u308C\u307E\u3059\u3002" : "\u3053\u306E\u307E\u307E\u3067\u306F\u8A18\u9332\u3055\u308C\u307E\u305B\u3093\u3002\u4E0B\u306E\u6B04\u306BAPI\u30AD\u30FC\u3092\u8CBC\u308A\u4ED8\u3051\u3066\u4FDD\u5B58\u3057\u3066\u304F\u3060\u3055\u3044\u3002";
    body.style.cssText = "font-size:16px;color:#3f3f46;margin-bottom:22px;";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "OK";
    btn.style.cssText = "width:100%;padding:14px 20px;border:0;border-radius:12px;cursor:pointer;background:" + (ready ? "#059669" : "#d97706") + ";color:#fff;font-size:18px;font-weight:700;";
    btn.addEventListener("click", () => overlay.remove());
    const keyBox = document.createElement("div");
    keyBox.style.cssText = "margin-top:10px;" + (ready ? "display:none;" : "");
    const keyInput = document.createElement("input");
    keyInput.type = "text";
    keyInput.value = apiKey;
    keyInput.placeholder = "API\u30AD\u30FC\u3092\u8CBC\u308A\u4ED8\u3051";
    keyInput.autocapitalize = "off";
    keyInput.spellcheck = false;
    keyInput.style.cssText = "width:100%;padding:12px;border:1px solid #d4d4d8;border-radius:10px;font-size:15px;color:#18181b;background:#fff;";
    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.textContent = "API\u30AD\u30FC\u3092\u4FDD\u5B58";
    saveBtn.style.cssText = "width:100%;margin-top:8px;padding:12px 20px;border:0;border-radius:10px;cursor:pointer;background:#3f3f46;color:#fff;font-size:15px;font-weight:700;";
    saveBtn.addEventListener("click", () => {
      apiKey = keyInput.value.trim();
      saveKey(apiKey);
      overlay.remove();
      ensureIndicator();
      showStartPopup();
      flush(true).then(updateGate);
    });
    keyBox.appendChild(keyInput);
    keyBox.appendChild(saveBtn);
    const keyBtn = document.createElement("button");
    keyBtn.type = "button";
    keyBtn.textContent = "API\u30AD\u30FC\u3092\u5909\u66F4\u3059\u308B";
    keyBtn.style.cssText = "width:100%;margin-top:10px;padding:10px 20px;border:1px solid #d4d4d8;border-radius:12px;cursor:pointer;background:#fff;color:#52525b;font-size:14px;" + (ready ? "" : "display:none;");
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
    log("\u958B\u59CB\u30DD\u30C3\u30D7\u30A2\u30C3\u30D7\u3092\u8868\u793A\u3057\u307E\u3057\u305F");
  }
  function maybeShowStartPopup() {
    if (!document.body) return;
    if (!isNaviScreen()) return;
    if (!apiKey) {
      showStartPopup();
      return;
    }
    try {
      if (sessionStorage.getItem(POPUP_SHOWN_KEY)) return;
    } catch (e) {
      return;
    }
    if (isLoginScreen()) return;
    try {
      sessionStorage.setItem(POPUP_SHOWN_KEY, "1");
    } catch (e) {
      return;
    }
    showStartPopup();
    setTimeout(() => {
      const popup = document.getElementById("smm-start-popup");
      if (popup) popup.remove();
    }, 3e3);
  }
  const HOME_CHECK_MS = 6e4;
  const home = { state: "idle", at: 0, status: 0, running: false };
  function isHomeScreen() {
    return CONFIG.homeUrlPattern.test(location.href);
  }
  function isNaviScreen() {
    return CONFIG.naviUrlPattern.test(location.href) || isLoginScreen();
  }
  function checkIfDue() {
    if (!apiKey || home.running) return;
    if (home.state !== "idle" && Date.now() - home.at <= HOME_CHECK_MS) return;
    if (home.state === "idle") home.state = "checking";
    runHomeCheck();
  }
  const HOME_SHOW_MS = 3e3;
  let homeOkAt = 0;
  let homeTapped = false;
  function recordingOk() {
    return !!apiKey && home.state === "ok" && pendingCount() === 0;
  }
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
  const USED_KEY = "smm-used";
  let memUsed = false;
  function markUsed() {
    memUsed = true;
    try {
      sessionStorage.setItem(USED_KEY, "1");
    } catch (e) {
    }
  }
  function used() {
    try {
      return memUsed || sessionStorage.getItem(USED_KEY) === "1";
    } catch (e) {
      return memUsed;
    }
  }
  function homeHidden() {
    return isHomeScreen() && !used() && homeExpired();
  }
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
  ["pointerdown", "touchstart", "click"].forEach(
    (ev) => document.addEventListener(ev, onTap, true)
  );
  function runHomeCheck() {
    if (home.running) return;
    home.running = true;
    postOnce("/api/study/ping", {}).then((r) => {
      home.running = false;
      home.at = Date.now();
      home.status = r && r.status || 0;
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
  function homeCardContent() {
    const pending = pendingCount();
    if (!apiKey) {
      return {
        tone: "warn",
        title: "\u26A0 \u8A18\u9332\u306E \u305B\u3063\u3066\u3044\u304C \u3042\u308A\u307E\u305B\u3093",
        detail: "API\u30AD\u30FC\u304C\u672A\u8A2D\u5B9A\u3067\u3059\u3002\u4E0A\u306E\u5E2F\u3092\u62BC\u3057\u3066\u3001\u8077\u54E1\u304C\u30AD\u30FC\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      };
    }
    if (home.state === "idle" || home.state === "checking") {
      return { tone: "wait", title: "\u{1F4E1} \u3044\u307E\u304B\u3089 \u8A18\u9332\u3092 \u304A\u3053\u306A\u3044\u307E\u3059", detail: "\u8A18\u9332\u3067\u304D\u308B\u304B \u78BA\u8A8D\u3057\u3066\u3044\u307E\u3059\u2026" };
    }
    if (home.state === "ok" && pending === 0) {
      return {
        tone: "ok",
        title: "\u{1F4E1} \u3044\u307E\u304B\u3089 \u8A18\u9332\u3092 \u304A\u3053\u306A\u3044\u307E\u3059 \u2705",
        detail: "\u8A18\u9332\u3067\u304D\u307E\u3059\uFF08\u901A\u4FE1\u30FB\u30AD\u30FC\u78BA\u8A8DOK " + hhmm(home.at) + "\uFF09\u3002\u3053\u306E\u307E\u307E\u59CB\u3081\u3066\u304F\u3060\u3055\u3044\u3002"
      };
    }
    if (home.state === "ok") {
      return {
        tone: "ng",
        title: "\u26A0 \u9001\u308C\u3066\u3044\u306A\u3044\u8A18\u9332\u304C \u3042\u308A\u307E\u3059",
        detail: "\u672A\u9001\u4FE1 " + pending + "\u4EF6\u3002\u81EA\u52D5\u3067\u9001\u308A\u76F4\u3057\u3066\u3044\u307E\u3059\u3002\u6D88\u3048\u306A\u3044\u5834\u5408\u306F\u8077\u54E1\u3092\u547C\u3093\u3067\u304F\u3060\u3055\u3044\u3002"
      };
    }
    const why = {
      badkey: "API\u30AD\u30FC\u304C\u9055\u3044\u307E\u3059\uFF08401\uFF09\u3002\u8077\u54E1\u304C\u30AD\u30FC\u3092\u5165\u308C\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
      timeout: "\u30B5\u30FC\u30D0\u30FC\u304B\u3089\u8FD4\u4E8B\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u901A\u4FE1\u304C\u6DF7\u3093\u3067\u3044\u307E\u3059\u3002",
      server: "\u30B5\u30FC\u30D0\u30FC\u306E\u4E0D\u8ABF\u3067\u3059\uFF08\u30B3\u30FC\u30C9 " + home.status + "\uFF09\u3002\u8077\u54E1\u306B\u4F1D\u3048\u3066\u304F\u3060\u3055\u3044\u3002",
      offline: "\u901A\u4FE1\u3067\u304D\u307E\u305B\u3093\u3002Wi-Fi\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
    };
    return {
      tone: "ng",
      title: "\u26A0 \u3044\u307E \u8A18\u9332\u3067\u304D\u307E\u305B\u3093",
      detail: (why[home.state] || "\u539F\u56E0\u4E0D\u660E\u3067\u3059\u3002") + "\uFF08" + hhmm(home.at) + "\u306B\u78BA\u8A8D\uFF09"
    };
  }
  const HOME_TONE_BG = {
    ok: "rgba(5,150,105,.97)",
    wait: "rgba(37,99,235,.97)",
    ng: "rgba(220,38,38,.97)",
    warn: "rgba(217,119,6,.97)"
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
      el.style.cssText = "position:fixed;top:34px;left:50%;transform:translateX(-50%);z-index:2147483646;width:min(560px,calc(100vw - " + side * 2 + "px));box-sizing:border-box;padding:12px 18px;border-radius:16px;color:#fff;text-align:center;font:400 14px/1.6 sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.4);pointer-events:none;user-select:none;";
      const t = document.createElement("div");
      t.style.cssText = "font-size:22px;font-weight:700;";
      const d = document.createElement("div");
      d.style.cssText = "font-size:14px;margin-top:2px;";
      el.appendChild(t);
      el.appendChild(d);
      el.__t = t;
      el.__d = d;
    }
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
  function getParams() {
    const p = new URLSearchParams(location.search);
    return {
      studentId: p.get("studentId") || "",
      roomId: p.get("roomId") || "",
      categoryId: p.get("categoryId") || "",
      trainingId: p.get("trainingId") || ""
    };
  }
  function textOf(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }
  function allLabelTexts() {
    return [...document.querySelectorAll("label")].map(textOf).filter(Boolean);
  }
  function extractResult() {
    const labels = allLabelTexts();
    const joined = labels.join(" | ");
    const params = getParams();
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
    let title = null;
    const tEl = document.querySelector('[height="blackBoardTitle"] label');
    if (tEl) title = textOf(tEl);
    if (!title && params.categoryId) title = `\u30AB\u30C6\u30B4\u30EA${params.categoryId}-${params.trainingId}`;
    let studentName = labels.find((t) => /さん$/.test(t)) || null;
    if (studentName) studentName = studentName.replace(/さん$/, "").trim();
    let date = null;
    const dm = joined.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    if (dm) date = `${dm[1]}\u6708${dm[2]}\u65E5`;
    return {
      studentId: params.studentId,
      roomId: params.roomId,
      studentName,
      title,
      score,
      average,
      max,
      cumulative,
      date
    };
  }
  let lastStartSig = "";
  let lastFinishSig = "";
  let finishEventId = "";
  let finishSeq = 0;
  let finishInFlight = false;
  let awayCount = 0;
  const AWAY_NEEDED = 3;
  function newEventId() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }
  function nextSeq() {
    const d = /* @__PURE__ */ new Date();
    const key = "smm-seq-" + d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    let n = 0;
    try {
      n = parseInt(GM_getValue(key, "0"), 10) || 0;
      GM_setValue(key, String(n + 1));
    } catch (e) {
    }
    return n + 1;
  }
  function handleStart() {
    if (!CONFIG.startUrlPattern.test(location.href)) {
      lastStartSig = "";
      noidStartAt = 0;
      return;
    }
    const params = getParams();
    if (!params.studentId) {
      if (!noidStartAt) noidStartAt = Date.now();
      return;
    }
    noidStartAt = 0;
    const title = params.categoryId ? `\u30AB\u30C6\u30B4\u30EA${params.categoryId}-${params.trainingId}` : null;
    const sig = `${params.studentId}|${location.pathname}|${params.categoryId}|${params.trainingId}`;
    if (sig === lastStartSig) return;
    lastStartSig = sig;
    const payload = {
      studentId: params.studentId,
      roomId: params.roomId,
      title,
      startTime: (/* @__PURE__ */ new Date()).toISOString(),
      eventId: newEventId()
    };
    log("\u958B\u59CB\u3092\u9001\u4FE1", payload);
    post("/api/study/start", payload).then((r) => {
      log("\u958B\u59CB\u306E\u9001\u4FE1\u7D50\u679C", r && r.ok);
    });
  }
  function handleFinish() {
    const onResultScreen = CONFIG.resultUrlPattern.test(location.href) || /(\d+)\s*ポイント/.test(document.body.innerText || "");
    const data = onResultScreen ? extractResult() : null;
    const hasScore = !!(data && data.score);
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
    if (!data.studentId) {
      if (!noidFinishAt) noidFinishAt = Date.now();
      log("\u7D50\u679C\u753B\u9762\u3067\u751F\u5F92\u306E\u756A\u53F7\u304C\u8AAD\u3081\u307E\u305B\u3093", location.href);
      return;
    }
    noidFinishAt = 0;
    const sig = `${data.studentId}|${data.title}|${data.score}|${data.date}`;
    if (sig === lastFinishSig) return;
    lastFinishSig = sig;
    if (!finishEventId) {
      finishEventId = newEventId();
      finishSeq = nextSeq();
    }
    data.eventId = finishEventId;
    data.seq = finishSeq;
    log("\u7D50\u679C\u3092\u9001\u4FE1", data);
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
  let lastUrl = location.href;
  setInterval(() => {
    paintIndicator();
    paintHomeCard();
    flush();
    handleAll();
    updateGate();
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      log("\u753B\u9762\u9077\u79FB:", location.href);
      setTimeout(handleAll, 300);
      setTimeout(maybeShowStartPopup, 400);
    }
  }, 700);
  window.addEventListener("popstate", () => setTimeout(handleAll, 300));
  ["fullscreenchange", "webkitfullscreenchange"].forEach(
    (ev) => document.addEventListener(ev, () => {
      paintIndicator();
      paintHomeCard();
      updateGate();
      const popup = document.getElementById("smm-start-popup");
      const root = uiRoot();
      if (popup && root && popup.parentElement !== root) root.appendChild(popup);
    })
  );
  let moTimer = null;
  const mo = new MutationObserver(() => {
    if (moTimer) clearTimeout(moTimer);
    moTimer = setTimeout(handleAll, 400);
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
  paintIndicator();
  paintHomeCard();
  suppressLongPressMenu();
  let noticeShown = false;
  function notifyUnconfigured() {
    if (noticeShown || apiKey) return;
    noticeShown = true;
    try {
      alert(
        "\u5B66\u7FD2\u8A18\u9332\u30D6\u30EA\u30C3\u30B8 v" + VERSION + " \u306F\u52D5\u3044\u3066\u3044\u307E\u3059\u3002\n\n\u753B\u9762\u4E0A\u90E8\u306E\u5E2F\u3092\u62BC\u3057\u3066\u3001API\u30AD\u30FC\u3092\u5165\u529B\u3057\u3066\u304F\u3060\u3055\u3044\u3002\n\u5E2F\u304C\u898B\u5F53\u305F\u3089\u306A\u3044\u3068\u304D\u306F\u3001\u5168\u753B\u9762\u8868\u793A\u3092\u4E00\u5EA6\u89E3\u9664\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
      );
    } catch (e) {
    }
  }
  setTimeout(notifyUnconfigured, 2500);
  setTimeout(() => {
    if (apiKey && isLoginScreen()) return;
    setTimeout(() => {
      if (apiKey && isLoginScreen()) return;
      maybeShowStartPopup();
    }, 1200);
  }, 1500);
  log("\u8D77\u52D5\u3057\u307E\u3057\u305F\u3002URL:", location.href);
})();
