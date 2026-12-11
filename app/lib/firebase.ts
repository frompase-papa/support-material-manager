// Firebase クライアント初期化。
//
// この firebaseConfig は「Webアプリに埋め込む前提の公開設定」であり、
// 秘密情報ではない（誰でもアプリのJSから見える性質のもの）。
// データ保護は Firebase Authentication（ログイン）＋ Firestore セキュリティルール
// （request.auth != null）で担保している。

import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyCb-dTKTvOQPhBmUnAiQCPWsFVaDHsEO-E",
  authDomain: "support-material-manager-5da03.firebaseapp.com",
  projectId: "support-material-manager-5da03",
  storageBucket: "support-material-manager-5da03.firebasestorage.app",
  messagingSenderId: "347757534509",
  appId: "1:347757534509:web:a4eeaa59482b9a0ba107a4",
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

/**
 * 共有ワークスペースのドキュメントID。教室ごとに1つのデータを共有する。
 * "default" は、教室を分ける前から使っていた置き場（最初の教室）。
 * 送迎アプリのポータルから入る（/sso）と、その教室の置き場がこのブラウザに記録される。
 * 記録が無い（メールアドレスで直接入った）ときは "default"。
 */
export const DEFAULT_WORKSPACE_ID = "default";
const WORKSPACE_KEY = "workspaceId";
const WORKSPACE_NAME_KEY = "workspaceName";
const WORKSPACE_RE = /^[A-Za-z0-9_-]{1,60}$/;

export function getWorkspaceId(): string {
  try {
    const v = localStorage.getItem(WORKSPACE_KEY);
    if (v && WORKSPACE_RE.test(v)) return v;
  } catch {
    /* 保存が使えない環境は既定の置き場 */
  }
  return DEFAULT_WORKSPACE_ID;
}

/** 画面に出す教室名。記録が無ければ空 */
export function getWorkspaceName(): string {
  try {
    return localStorage.getItem(WORKSPACE_NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveWorkspace(id: string, name: string) {
  try {
    if (WORKSPACE_RE.test(id)) {
      localStorage.setItem(WORKSPACE_KEY, id);
      localStorage.setItem(WORKSPACE_NAME_KEY, name);
    }
  } catch {
    /* 保存できなくても、既定の置き場で動く */
  }
}

/**
 * 教室ごとの、アセスメントシートの初期URL。
 * 画面で登録されていない教室は、ここのURLを全端末で使う（画面で登録すればそちらが優先）。
 * 置き場の名前は getWorkspaceId() と同じ。"default" は最初の教室（西宮南昭和町教室）。
 */
export const DEFAULT_ASSESSMENT_URLS: Record<string, string> = {
  default:
    "https://docs.google.com/spreadsheets/d/1tI5TqkT6xp-z1QlULHiqNW9pLCxbwTKNGG-tBuV1K9c/edit?gid=1894412863#gid=1894412863",
};
