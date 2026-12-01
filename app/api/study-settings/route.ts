// 送迎管理アプリから「生徒ごとの学習設定（SSTの有無・プリント枚数）」を受け取って保存するAPI。
//
// 送迎アプリの児童管理で設定を変えると、ここが呼ばれる。設定は送迎アプリを正とするので、
// 届いた生徒の分は毎回まるごと置き換える。保存先は workspace ドキュメントの studentStudy 欄
// （児童名 -> { hasSST, printCount } を JSON 文字列にしたもの）。
//
// ★ 画面の共有データ（json 欄）の中には入れないこと。
//   画面は操作のたびに json 欄を「自分が持っている内容」で書き直すので、
//   開きっぱなしの古い画面（この設定を知らない版）や保存待ちの画面が、届いた設定を消してしまっていた。
//   別の欄にしておけば、画面の保存では触られない。
//
// 認証: ヘッダー x-api-key が SHIFT_ATTENDANCE_API_KEY と一致すること（/api/absence と同じ合言葉）。

import { getAdminDb } from "@/app/lib/firebaseAdmin";
import { normalizeName, buildKnownIndex } from "@/app/lib/nameMatch";
import { knownNamesInPriorityOrder, type WorkspaceData } from "@/app/lib/studentMerge";
import { MAX_PRINT_COUNT, type StudentStudy } from "@/app/lib/teachingMaterials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WORKSPACE_ID = "default";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-api-key",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function checkApiKey(req: Request): boolean {
  const key = req.headers.get("x-api-key");
  if (!key) return false;
  const allowed = (process.env.SHIFT_ATTENDANCE_API_KEY ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  return allowed.includes(key);
}

export async function POST(req: Request) {
  if (!process.env.SHIFT_ATTENDANCE_API_KEY) {
    return Response.json(
      { ok: false, error: "server not configured (SHIFT_ATTENDANCE_API_KEY)" },
      { status: 503, headers: CORS_HEADERS }
    );
  }
  if (!checkApiKey(req)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401, headers: CORS_HEADERS });
  }

  const body = (await req.json().catch(() => null)) as { children?: unknown } | null;
  if (!Array.isArray(body?.children)) {
    return Response.json({ ok: false, error: "children must be an array" }, { status: 400, headers: CORS_HEADERS });
  }
  const incoming: { name: string; study: StudentStudy }[] = [];
  for (const c of body.children as Record<string, unknown>[]) {
    const name = typeof c?.name === "string" ? c.name.trim() : "";
    if (!name) continue;
    const n = Math.round(Number(c.printCount));
    incoming.push({
      name,
      study: {
        hasSST: c.hasSST !== false && c.hasSST !== 0,
        printCount: Number.isFinite(n) ? Math.max(1, Math.min(MAX_PRINT_COUNT, n)) : 3,
      },
    });
  }

  const db = getAdminDb();
  if (!db) {
    return Response.json(
      { ok: false, error: "server not configured (FIREBASE_SERVICE_ACCOUNT)" },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const ref = db.collection("workspace").doc(WORKSPACE_ID);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    let data: Record<string, unknown> = {};
    const raw = snap.exists ? snap.get("json") : null;
    if (typeof raw === "string") {
      try {
        data = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        // 壊れたデータは触らない（上書きして消さないため）
        return { ok: false as const, error: "stored data is not readable" };
      }
    }

    // 届いた生徒の分だけ置き換える（届かなかった生徒の設定は残す）。
    // 以前 json 欄の中に入れていた分があれば、それも引き継ぐ
    let saved: Record<string, StudentStudy> = (data.studentStudy as Record<string, StudentStudy> | undefined) ?? {};
    const savedRaw = snap.exists ? snap.get("studentStudy") : null;
    if (typeof savedRaw === "string") {
      try {
        saved = JSON.parse(savedRaw) as Record<string, StudentStudy>;
      } catch {
        /* 読めなければ届いた分だけで作り直す */
      }
    }

    // 既にこのアプリが持っている児童名にそろえる（児童名がそのままIDなので、表記ゆれで別人にしない）。
    // 名前が出る全ての場所（出席・送迎アプリの追加・この画面の追加・提供形態・メモ・保存済みのSST設定など）から集める
    const byNormalized = buildKnownIndex(knownNamesInPriorityOrder({ ...(data as WorkspaceData), studentStudy: saved }));
    const next: Record<string, StudentStudy> = { ...saved };
    const unmatched: string[] = [];
    for (const { name, study } of incoming) {
      const hit = byNormalized.get(normalizeName(name));
      if (!hit) unmatched.push(name);
      next[hit ?? name] = study;
    }

    tx.set(ref, { studentStudy: JSON.stringify(next) }, { merge: true });
    return { ok: true as const, count: incoming.length, unmatched };
  });

  if (!result.ok) {
    return Response.json(result, { status: 500, headers: CORS_HEADERS });
  }
  return Response.json(result, { headers: CORS_HEADERS });
}
