// 「生徒設定」で変えたSSTの有無・プリント枚数を、送迎アプリへ知らせる中継API。
// 送迎アプリはこの値を、カレンダー（週の表）と生徒管理の表示に使う。
//
// 画面からは「どの生徒の分を送るか（names）」だけを受け取り、値そのものは
// Firestore の studentStudy 欄から読んで送る。画面から値を受け取らないので、
// 誰がこれを呼んでも、保存済みの内容を送り直すことしかできない。
// 合言葉（APIキー）をブラウザに出さないよう、ここ（サーバー）で付けて呼ぶ。
//   SHIFT_ATTENDANCE_API_KEY … 送迎アプリの ATTENDANCE_API_KEY と同じ値
//   SHIFT_APP_BASE           … 送迎アプリのURL（未設定なら本番URLを使う）

import { getAdminDb } from "@/app/lib/firebaseAdmin";
import { parseWorkspace } from "@/app/lib/workspace";
import type { StudentStudy } from "@/app/lib/teachingMaterials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_BASE = "https://shift-manager-self.vercel.app";

export async function POST(req: Request) {
  const key = process.env.SHIFT_ATTENDANCE_API_KEY;
  if (!key) {
    return Response.json({ ok: false, error: "送迎アプリとの連携が未設定です（SHIFT_ATTENDANCE_API_KEY）" }, { status: 503 });
  }
  const db = getAdminDb();
  if (!db) {
    return Response.json({ ok: false, error: "server not configured (FIREBASE_SERVICE_ACCOUNT)" }, { status: 500 });
  }

  const body = (await req.json().catch(() => null)) as { names?: unknown; workspace?: unknown } | null;
  const names = Array.isArray(body?.names) ? body.names.filter((n): n is string => typeof n === "string") : null;

  const workspace = parseWorkspace(body?.workspace);
  const snap = await db.collection("workspace").doc(workspace).get();
  const raw = snap.exists ? snap.get("studentStudy") : null;
  let saved: Record<string, StudentStudy> = {};
  if (typeof raw === "string" && raw) {
    try {
      saved = JSON.parse(raw) as Record<string, StudentStudy>;
    } catch {
      return Response.json({ ok: false, error: "stored data is not readable" }, { status: 500 });
    }
  }
  const children = Object.entries(saved)
    .filter(([name]) => !names || names.includes(name))
    .map(([name, s]) => ({ name, hasSST: s.hasSST, printCount: s.printCount }));
  if (children.length === 0) return Response.json({ ok: true, updated: 0, unmatched: [] });

  const base = (process.env.SHIFT_APP_BASE || DEFAULT_BASE).replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/study-settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: JSON.stringify({ children, workspace }),
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      console.warn("[送迎アプリ連携] SST・枚数の反映に失敗", res.status);
      return Response.json({ ok: false, error: `送迎アプリがエラーを返しました（${res.status}）` }, { status: 502 });
    }
    if (json?.unmatched?.length) console.warn("[送迎アプリ連携] 送迎アプリに無い名前", json.unmatched.join("、"));
    return Response.json(json ?? { ok: true });
  } catch {
    return Response.json({ ok: false, error: "送迎アプリに接続できませんでした" }, { status: 502 });
  }
}
