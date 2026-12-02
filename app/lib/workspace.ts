// 教室ごとのデータの置き場（Firestore の workspace ドキュメントのID）。サーバー側（API）用。
// 送迎アプリが各APIの本文に workspace を付けて呼ぶ。無い・不正なときは "default"（最初の教室）。

const WORKSPACE_RE = /^[A-Za-z0-9_-]{1,60}$/;

export function parseWorkspace(v: unknown): string {
  return typeof v === "string" && WORKSPACE_RE.test(v) ? v : "default";
}
