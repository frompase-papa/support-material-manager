// 画面・CSVでの重複のまとめ方（dedupeFinishes）の検証。
//
//   node --experimental-strip-types scripts/test-finish-dedupe.ts
//
// 2026-12-07、山中輝さんが「9問」になった。
// 同じ回の結果が、別々の固有番号で2件届いたため（じゃんけん 185点 が同じ分に2件）。
// 固有番号だけの判定では見抜けなかった。
// 一方で「8問やったのに7問に見える」ことも過去にあったので、
// 本当の2回目を潰さないことも同じくらい大事。

import { dedupeFinishes, type FinishLike } from "../app/lib/finishDedupe.ts";

const out: string[] = [];
const check = (name: string, ok: boolean, detail = "") =>
  out.push(`${ok ? "PASS" : "**FAIL**"}  ${name}${detail ? "  … " + detail : ""}`);

let n = 0;
function ev(p: Partial<FinishLike> & { eventId?: string | null }): FinishLike {
  n += 1;
  return {
    type: "finish",
    studentName: "山中 輝",
    title: "じゃんけん",
    score: 185,
    average: 150,
    max: 195,
    cumulative: 5000,
    studyDate: "12月7日",
    eventId: "e" + n,
    ...p,
  };
}

// 今日の実例: 同じ回が別々の固有番号で2件届いた → 1件にまとまる
{
  const list = [ev({}), ev({})]; // 固有番号は違うが、点数も累計も同じ
  check("別の固有番号でも、累計まで同じなら同じ回として1件", dedupeFinishes(list).length === 1,
    `${dedupeFinishes(list).length}件`);
}

// 本当にもう一度やった: 同じ点数でも累計が増えている → 2件のまま
{
  const list = [ev({ cumulative: 5000 }), ev({ cumulative: 5185 })];
  check("同じ点数でも累計が増えていれば2件のまま", dedupeFinishes(list).length === 2,
    `${dedupeFinishes(list).length}件`);
}

// 同じ固有番号（送り直し）→ 1件
{
  const list = [ev({ eventId: "same" }), ev({ eventId: "same", score: 180 })];
  check("同じ固有番号は1件", dedupeFinishes(list).length === 1);
}

// 累計が取れていない記録は、内容では潰さない（本当の2回目かもしれない）
{
  const list = [ev({ cumulative: null }), ev({ cumulative: null })];
  check("累計が取れていなければ潰さない", dedupeFinishes(list).length === 2,
    `${dedupeFinishes(list).length}件`);
}

// 0点は累計が増えない。0点を2回やっても潰さない
{
  const list = [
    ev({ title: "おむすびころり", score: 0, cumulative: 5000 }),
    ev({ title: "おむすびころり", score: 0, cumulative: 5000 }),
  ];
  check("0点を続けて2回やっても潰さない", dedupeFinishes(list).length === 2,
    `${dedupeFinishes(list).length}件`);
}

// 別の生徒・別の教材は潰さない
{
  const list = [
    ev({}),
    ev({ studentName: "戎 将真" }),
    ev({ title: "これいくら" }),
  ];
  check("生徒や教材が違えば別件", dedupeFinishes(list).length === 3,
    `${dedupeFinishes(list).length}件`);
}

// 固有番号が無い古い記録: 従来どおり内容全体が同じなら1件
{
  const list = [ev({ eventId: null }), ev({ eventId: null })];
  check("固有番号が無い古い記録は、内容が同じなら1件", dedupeFinishes(list).length === 1,
    `${dedupeFinishes(list).length}件`);
}

// 開始の記録や、名前の無い記録は数えない（従来どおり）
{
  const list = [
    ev({}),
    ev({ type: "start" }),
    ev({ studentName: null, cumulative: 1 }),
    ev({ studentName: "10000534", cumulative: 2 }),
  ];
  check("開始・名前なし・番号だけは数えない", dedupeFinishes(list).length === 1,
    `${dedupeFinishes(list).length}件`);
}

// 8回やったら8件（今日の山中輝さんの実データ。じゃんけん185が重複した9件）
{
  const rows: [string, number, number][] = [
    ["かぞえよう", 168, 4000], ["なんだろう1", 175, 4175], ["これいくら", 129, 4304],
    ["なんだろう2", 167, 4471], ["なんばんめ", 158, 4629], ["どっちが〇", 195, 4824],
    ["なんだろう1", 171, 4995], ["じゃんけん", 185, 5180], ["じゃんけん", 185, 5180],
  ];
  const list = rows.map(([title, score, cumulative]) => ev({ title, score, cumulative }));
  const r = dedupeFinishes(list);
  check("今日の実データ（9件）が8件になる", r.length === 8, `${r.length}件`);
}

// 同じ点数が続く本当の8回（累計はそのつど増える）→ 8件のまま
{
  const list = Array.from({ length: 8 }, (_, i) => ev({ score: 100, cumulative: 1000 + i * 100 }));
  check("点数がすべて同じでも、累計が増えていれば8件", dedupeFinishes(list).length === 8,
    `${dedupeFinishes(list).length}件`);
}

console.log(out.join("\n"));
const failed = out.some((x) => x.includes("FAIL"));
console.log(failed ? "\n=== 失敗あり ===" : "\n=== すべて成功 ===");
process.exit(failed ? 1 : 0);
