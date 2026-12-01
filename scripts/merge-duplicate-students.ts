// 生徒設定に「同じ生徒が2人」出ているとき、保存データを調べて、1人にまとめる。
//
// 使い方（本番のデータを読むので、FIREBASE_SERVICE_ACCOUNT が必要）:
//   1) 確認だけ（何も書き込まない）
//        node --experimental-strip-types scripts/merge-duplicate-students.ts
//   2) 確認して問題なければ、実際にまとめる
//        node --experimental-strip-types scripts/merge-duplicate-students.ts --apply
//
// FIREBASE_SERVICE_ACCOUNT は、環境変数、または .env.local（このフォルダ）から読む。
// Vercel の Environment Variables にある値（秘密鍵JSONを1行にしたもの）と同じ。
//
// 安全のための決まり
//   ・どちらの場合も、最初に今のデータをそのまま ../shift-manager-backup/ に保存する（戻せる）。
//   ・まとめるのは、workspace/default の json と studentStudy だけ。学習履歴（study 系）は触らない。
//   ・同じ項目に別々の内容が入っている組（提供形態・支援メモ・同じ日の教材の割り当てなど）は、
//     勝手に混ぜず、まとめずに報告だけする。
//   ・書き込む直前にデータを読み直し、確認した時から変わっていたら中止する（他の人の保存を消さない）。
//   ・書き込んだあと、読み直して「名前が1つも消えていない・二重が残っていない」を確かめる。

import fs from "node:fs";
import path from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { normalizeName } from "../app/lib/nameMatch.ts";
import { planMerge, personKeys, type WorkspaceData } from "../app/lib/studentMerge.ts";

const APPLY = process.argv.includes("--apply");
const WORKSPACE_ID = "default";

function loadEnvLocal() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || process.env[m[1]]) continue;
    let v = m[2];
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}

/** 見た目が同じで違う文字（﨑／崎、全角／半角スペースなど）を見分けるための、文字コード表示 */
const codes = (s: string) => [...s].map((c) => "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")).join(" ");

async function main() {
  loadEnvLocal();
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.error("FIREBASE_SERVICE_ACCOUNT がありません。.env.local に入れるか、環境変数で渡してください。");
    process.exit(2);
  }
  const sa = JSON.parse(raw) as Record<string, string>;
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, "\n");
  const db = getFirestore(initializeApp({ credential: cert(sa as Parameters<typeof cert>[0]) }));
  const ref = db.collection("workspace").doc(WORKSPACE_ID);

  const snap = await ref.get();
  if (!snap.exists) {
    console.error("workspace/default が見つかりません。");
    process.exit(2);
  }
  const jsonRaw = snap.get("json");
  const studyRaw = snap.get("studentStudy");
  if (typeof jsonRaw !== "string") {
    console.error("json 欄が文字列ではありません。何もしません。");
    process.exit(2);
  }

  // ---- バックアップ（必ず先に。確認だけのときも取る）----
  const dir = path.join(process.cwd(), "..", "shift-manager-backup");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupFile = path.join(dir, `support-workspace-${stamp}.json`);
  fs.writeFileSync(
    backupFile,
    JSON.stringify({ takenAt: new Date().toISOString(), docPath: `workspace/${WORKSPACE_ID}`, updateTime: snap.updateTime?.toDate().toISOString(), fields: { json: jsonRaw, studentStudy: studyRaw ?? null } }, null, 2),
  );
  console.log(`バックアップを保存しました: ${backupFile}\n`);

  let data: WorkspaceData;
  let study: Record<string, unknown> = {};
  try {
    data = JSON.parse(jsonRaw) as WorkspaceData;
    if (typeof studyRaw === "string") study = JSON.parse(studyRaw) as Record<string, unknown>;
  } catch {
    console.error("保存データを読めませんでした（壊れている可能性）。何もしません。");
    process.exit(2);
  }
  const input: WorkspaceData = { ...data, studentStudy: { ...((data.studentStudy as object | undefined) ?? {}), ...study } };
  const plan = planMerge(input, normalizeName);

  if (plan.groups.length === 0) {
    console.log("同じ人の別表記（二重登録）は見つかりませんでした。");
    console.log("→ 保存データ上は重複していません。画面だけで二重に見える場合は、画面の読み込みを調べる必要があります。");
    return;
  }

  console.log(`同じ人の別表記が ${plan.groups.length} 組見つかりました。\n`);
  for (const g of plan.groups) {
    console.log(`■ ${g.canonical}  （${g.merged ? "まとめます" : "★まとめません（競合あり）"}）`);
    console.log(`   残す綴り: 「${g.canonical}」 … ${g.canonicalReason}`);
    for (const v of g.variants) {
      const where = Object.entries(v.counts).map(([f, n]) => `${f}×${n}`).join(", ");
      console.log(`   ${v.name === g.canonical ? "残す " : "消える"} 「${v.name}」 ${codes(v.name)}`);
      console.log(`          出てくる場所: ${where}`);
    }
    for (const c of g.conflicts) console.log(`   ⚠ 競合: ${c}`);
    console.log("");
  }

  const mergeable = plan.groups.filter((g) => g.merged).length;
  const blocked = plan.groups.length - mergeable;
  console.log(`まとめられる: ${mergeable} 組 ／ 競合のためそのまま: ${blocked} 組`);
  if (!plan.changed) {
    console.log("まとめられる組が無いので、書き込みはありません。競合の内容を確認して、どちらを残すか決めてください。");
    return;
  }
  if (!APPLY) {
    console.log("\n※ 確認だけです。何も書き込んでいません。内容に問題なければ、--apply を付けてもう一度実行してください。");
    return;
  }

  // ---- 書き込み ----
  const nextStudy = (plan.next.studentStudy ?? {}) as Record<string, unknown>;
  const { studentStudy: _drop, ...nextJsonBody } = plan.next;
  void _drop;
  // json 欄の中の古い studentStudy は、元のまま残す（このスクリプトでは触らない）
  const nextJson: WorkspaceData = { ...nextJsonBody };
  if (data.studentStudy !== undefined) nextJson.studentStudy = plan.next.studentStudy;

  await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    if (cur.get("json") !== jsonRaw || (cur.get("studentStudy") ?? null) !== (studyRaw ?? null)) {
      throw new Error("確認したあとに、他の人がデータを保存しました。安全のため中止しました。もう一度、確認から実行してください。");
    }
    tx.set(ref, { json: JSON.stringify(nextJson), ...(studyRaw !== undefined && studyRaw !== null ? { studentStudy: JSON.stringify(nextStudy) } : {}) }, { merge: true });
  });

  // ---- 検証 ----
  const after = await ref.get();
  const afterData = JSON.parse(after.get("json")) as WorkspaceData;
  const afterStudy = typeof after.get("studentStudy") === "string" ? (JSON.parse(after.get("studentStudy")) as Record<string, unknown>) : {};
  const afterInput: WorkspaceData = { ...afterData, studentStudy: { ...((afterData.studentStudy as object | undefined) ?? {}), ...afterStudy } };
  const check = planMerge(afterInput, normalizeName);
  const beforeKeys = personKeys(input, normalizeName);
  const afterKeys = personKeys(afterInput, normalizeName);
  const lost = [...beforeKeys].filter((k) => !afterKeys.has(k));
  const remaining = check.groups.filter((g) => g.merged).length;
  console.log(`
書き込みました。読み直して確認:`);
  console.log(`  ・まとめた後も残っている二重（競合で保留した組を除く）: ${remaining} 組`);
  console.log(`  ・まとめる前にいた人が、まとめた後にいなくなっていないか: ${lost.length === 0 ? "OK（全員残っています）" : "★NG 消えた人: " + lost.join(", ")}`);
  console.log(`元に戻したいときは、バックアップ ${backupFile} の fields.json / fields.studentStudy を workspace/default に書き戻します。`);
}

main().catch((e) => {
  console.error("失敗:", e instanceof Error ? e.message : e);
  process.exit(1);
});
