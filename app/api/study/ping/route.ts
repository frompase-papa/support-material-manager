// 記録できる状態かの確認API。
// タブレットのホーム画面で「今から記録を行います」と出すときに呼ぶ。
// 何も書き込まない。鍵が合っていて、データベースに届くことだけを確かめる。

import { getAdminDb } from "@/app/lib/firebaseAdmin";
import { CORS_HEADERS, checkApiKey } from "@/app/lib/studyApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  if (!checkApiKey(req)) {
    return Response.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: CORS_HEADERS }
    );
  }
  const db = getAdminDb();
  if (!db) {
    return Response.json(
      { ok: false, error: "server not configured (FIREBASE_SERVICE_ACCOUNT)" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
  try {
    // 1件だけ読んで、データベースに本当に届くことを確かめる
    await db.collection("studyEvents").limit(1).get();
  } catch {
    return Response.json(
      { ok: false, error: "database unreachable" },
      { status: 503, headers: CORS_HEADERS }
    );
  }
  return Response.json({ ok: true }, { headers: CORS_HEADERS });
}
