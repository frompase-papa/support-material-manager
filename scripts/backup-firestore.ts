// 本番（Firestore）の全データを、そのままJSONに保存するバックアップ。読むだけで、何も書き換えない。
//
//   node --experimental-strip-types scripts/backup-firestore.ts
//
// FIREBASE_SERVICE_ACCOUNT は、環境変数、または .env.local（このフォルダ）から読む。
// 保存先: ../shift-manager-backup/firestore-YYYY-MM-DDTHH-mm-ss.json
// workspace（画面の共有データ）と、学習記録など、すべてのコレクションを保存する。
// 重複の整理（merge-duplicate-students.ts）や、デプロイの前に、必ず実行しておくこと。

import fs from "node:fs";
import path from "node:path";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, type Firestore, type DocumentReference } from "firebase-admin/firestore";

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

type Dump = Record<string, { id: string; data: unknown; sub?: Dump }[]>;

async function dumpCollections(refs: { listCollections(): Promise<{ id: string; get(): Promise<{ docs: { id: string; data(): unknown; ref: DocumentReference }[] }> }[]> }): Promise<Dump> {
  const out: Dump = {};
  for (const col of await refs.listCollections()) {
    const snap = await col.get();
    out[col.id] = [];
    for (const d of snap.docs) {
      const sub = await dumpCollections(d.ref);
      out[col.id].push({ id: d.id, data: d.data(), ...(Object.keys(sub).length ? { sub } : {}) });
    }
  }
  return out;
}

async function main() {
  loadEnvLocal();
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.error("FIREBASE_SERVICE_ACCOUNT がありません。.env.local に入れるか、環境変数で渡してください。本番は保存できませんでした。");
    process.exit(2);
  }
  const sa = JSON.parse(raw) as Record<string, string>;
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\n/g, "\n");
  const db: Firestore = getFirestore(initializeApp({ credential: cert(sa as Parameters<typeof cert>[0]) }));
  const data = await dumpCollections(db as unknown as Parameters<typeof dumpCollections>[0]);
  const dir = path.join(process.cwd(), "..", "shift-manager-backup");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `firestore-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify({ takenAt: new Date().toISOString(), collections: data }, (_, v) => (v && typeof v === "object" && typeof v.toDate === "function" ? { __timestamp: v.toDate().toISOString() } : v)));
  for (const [name, docs] of Object.entries(data)) console.log(`  ${name.padEnd(24)} ${docs.length} 件`);
  console.log(`\n保存しました:\n${file}`);
}
main().catch((e) => { console.error("失敗:", e instanceof Error ? e.message : e); process.exit(1); });
