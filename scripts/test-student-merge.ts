// 生徒の二重登録の検出・統合（studentMerge）と、名前そろえ（normalizeName）の検証。
//
//   node --experimental-strip-types scripts/test-student-merge.ts
//
// 「塩崎レオナルド優馬」「脇山貴尋」が生徒設定に2人ずつ出た件を受けて作った。
// 児童名そのものがIDなので、表記の違い（スペース・異体字・半角カナ）で別人として増える。

import { normalizeName, buildKnownIndex } from "../app/lib/nameMatch.ts";
import { planMerge, personKeys, knownNamesInPriorityOrder, type WorkspaceData } from "../app/lib/studentMerge.ts";

const out: string[] = [];
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  out.push(`${ok ? "PASS" : "**FAIL**"}  ${name}${detail ? "  … " + detail : ""}`);
};

// ---- 名前そろえ ----
check("スペースの有無・全角半角が違っても同じ", normalizeName("脇山 貴尋") === normalizeName("脇山　貴尋") && normalizeName("脇山貴尋") === normalizeName("脇山　貴尋"));
check("異体字（﨑／崎）をそろえる", normalizeName("塩﨑レオナルド優馬") === normalizeName("塩崎レオナルド優馬"));
check("半角カナ（ﾚｵﾅﾙﾄﾞ）を全角にそろえる", normalizeName("塩崎ﾚｵﾅﾙﾄﾞ優馬") === normalizeName("塩崎レオナルド優馬"));
check("名前の区切りの「・」の有無が違っても同じ", normalizeName("塩崎レオナルド・優馬") === normalizeName("塩崎レオナルド優馬"));
check("別人は別のまま", normalizeName("山本 蒼太") !== normalizeName("山本 捺芽") && normalizeName("山中 潤") !== normalizeName("山中 輝"));
const idx = buildKnownIndex(["脇山　貴尋", "脇山 貴尋"]);
check("既知の名前の索引は、先に渡した綴りへ寄せる", idx.get(normalizeName("脇山貴尋")) === "脇山　貴尋");

// ---- 統合 ----
const A = "塩﨑　レオナルド優馬"; // HUG（全角スペース・異体字）
const A2 = "塩崎レオナルド優馬"; // 送迎アプリ
const B = "脇山　貴尋";
const B2 = "脇山 貴尋";
const data = (): WorkspaceData => ({
  presentByDate: { "2026-12-01": [A, B, "山本 蒼太"], "2026-12-02": [A, "山本 蒼太"] },
  absentByDate: {},
  transportAdditions: { "2026-12-01": [A2, B2], "2026-12-03": [A2] },
  transportAbsences: { "2026-12-02": [B2] },
  supportAdditions: {},
  supportAbsences: {},
  typeById: { [A2]: "curriculum", "山本 蒼太": "alternate" },
  notes: { [B2]: "声かけを丁寧に" },
  assignments: { [`${A2}_2026-12-03`]: ["m1", "m2"], [`${A}_2026-12-01`]: ["m3"], "山本 蒼太_2026-12-01": ["m9"] },
  overrides: {},
  floorRecorders: { [`${B2}_2026-12-02`]: "田中" },
  studentStudy: { [A2]: { hasSST: true, printCount: 2 }, [B]: { hasSST: false, printCount: 3 } },
  materials: [{ id: "m1" }],
  assessmentUrl: "https://example.com",
});

{
  const d = data();
  const before = JSON.stringify(d);
  const plan = planMerge(d, normalizeName);
  check("入力データは書き換えない", JSON.stringify(d) === before);
  check("重複している2名（2組）を見つける", plan.groups.length === 2, plan.groups.map((g) => g.canonical).join(" / "));
  check("残す綴りはHUG側（塩﨑　レオナルド優馬／脇山　貴尋）", plan.groups.some((g) => g.canonical === A) && plan.groups.some((g) => g.canonical === B));
  check("競合が無いので2組とも統合する", plan.groups.every((g) => g.merged && g.conflicts.length === 0));
  const n = plan.next;
  const all = [
    ...Object.values(n.presentByDate ?? {}), ...Object.values(n.transportAdditions ?? {}), ...Object.values(n.transportAbsences ?? {}),
  ].flat();
  check("統合後、名前の一覧に旧綴りが残らない", !all.includes(A2) && !all.includes(B2));
  check("同じ日に両方の綴りがあっても1人にまとまる（2026-12-01）", (n.transportAdditions!["2026-12-01"] ?? []).filter((x) => x === B).length === 1);
  check("提供形態（旧綴りだけにあった内容）を引き継ぐ", (n.typeById as Record<string, string>)[A] === "curriculum" && !(A2 in (n.typeById ?? {})));
  check("支援メモを引き継ぐ", (n.notes as Record<string, string>)[B] === "声かけを丁寧に");
  const asg = n.assignments as Record<string, string[]>;
  check("教材の割り当て（名前_日付のキー）を引き継ぐ", JSON.stringify(asg[`${A}_2026-12-03`]) === JSON.stringify(["m1", "m2"]) && asg[`${A}_2026-12-01`]?.[0] === "m3" && !Object.keys(asg).some((k) => k.startsWith(A2)));
  check("記録担当を引き継ぐ", (n.floorRecorders as Record<string, string>)[`${B}_2026-12-02`] === "田中");
  const st = n.studentStudy as Record<string, unknown>;
  check("SST・枚数は、残す綴りの内容を優先し、旧綴りは消える", JSON.stringify(st[B]) === JSON.stringify({ hasSST: false, printCount: 3 }) && JSON.stringify(st[A]) === JSON.stringify({ hasSST: true, printCount: 2 }) && !(A2 in st));
  check("他の生徒のデータは変わらない", JSON.stringify(n.presentByDate!["2026-12-01"]).includes("山本 蒼太") && asg["山本 蒼太_2026-12-01"]?.[0] === "m9" && (n.typeById as Record<string, string>)["山本 蒼太"] === "alternate");
  check("名前以外の項目（教材マスタ・URL）は変わらない", JSON.stringify(n.materials) === JSON.stringify(d.materials) && n.assessmentUrl === d.assessmentUrl);
  const keysBefore = personKeys(d, normalizeName), keysAfter = personKeys(n, normalizeName);
  check("まとめる前にいた人は、まとめた後も全員いる（人は減らない）", [...keysBefore].every((k) => keysAfter.has(k)) && keysAfter.size === keysBefore.size);
  const idx2 = buildKnownIndex(knownNamesInPriorityOrder(d));
  check("送迎アプリから別表記で来ても、名簿の綴り（HUG側）に寄る", idx2.get(normalizeName("塩崎 レオナルド優馬")) === A && idx2.get(normalizeName("脇山貴尋")) === B);
  const again = planMerge(n, normalizeName);
  check("もう一度かけても何も変わらない（冪等）", again.groups.length === 0 && !again.changed);
}

// 競合: 別々の提供形態が入っているときは、勝手に混ぜない
{
  const d = data();
  (d.typeById as Record<string, string>)[A] = "alternate"; // A=alternate, A2=curriculum で食い違い
  const plan = planMerge(d, normalizeName);
  const g = plan.groups.find((x) => x.canonical === A)!;
  check("提供形態が食い違う組は統合せず、競合として返す", !g.merged && g.conflicts.length > 0, g.conflicts.join(" / "));
  check("競合の組のデータは1文字も変えない", JSON.stringify((plan.next.typeById as object)) === JSON.stringify(d.typeById) && JSON.stringify(plan.next.assignments) === JSON.stringify(d.assignments));
  const g2 = plan.groups.find((x) => x.canonical === B)!;
  check("競合のない別の組（脇山）は統合される", g2.merged);
}
// 競合: 同じ日の割り当てが別内容
{
  const d = data();
  (d.assignments as Record<string, string[]>)[`${A}_2026-12-03`] = ["mX"];
  const plan = planMerge(d, normalizeName);
  const g = plan.groups.find((x) => x.canonical === A)!;
  check("同じ日の教材の割り当てが別内容なら、統合せず競合として返す", !g.merged && g.conflicts.some((c) => c.startsWith("assignments")));
}
// 重複が無いデータ
{
  const d: WorkspaceData = { presentByDate: { "2026-12-01": ["山本 蒼太", "山本 捺芽"] }, typeById: { "山本 蒼太": "alternate" } };
  const plan = planMerge(d, normalizeName);
  check("重複が無ければ何もしない", plan.groups.length === 0 && !plan.changed && plan.next === d);
}

// ---- 新しく入ってきたとき、二重にならない ----
// 画面の importMonth（HUG取込）と、受信API（/api/absence）がやっているのと同じ寄せ方
const roster = (d: WorkspaceData) => personKeys(d, normalizeName).size;
const mapTo = (d: WorkspaceData, n: string) => buildKnownIndex(knownNamesInPriorityOrder(d)).get(normalizeName(n)) ?? n;
{
  // 送迎アプリから先に来ていた子（HUGにはまだ無い）に、あとからHUGの別表記が来る
  const d: WorkspaceData = { transportAdditions: { "2026-12-01": [A2] } };
  const hugName = mapTo(d, A);
  check("送迎アプリが先 → あとからHUGの別表記が来ても、既にある綴りに寄る", hugName === A2, hugName);
  const merged: WorkspaceData = { ...d, presentByDate: { "2026-12-02": [hugName] } };
  check("   名簿は1人のまま", roster(merged) === 1 && planMerge(merged, normalizeName).groups.length === 0);
}
{
  // HUGが先にあり、送迎アプリから別表記で来る
  const d: WorkspaceData = { presentByDate: { "2026-12-01": [A] } };
  const apiName = mapTo(d, A2);
  const merged: WorkspaceData = { ...d, transportAdditions: { "2026-12-03": [apiName] } };
  check("HUGが先 → 送迎アプリの別表記は、HUGの綴りに寄る。名簿は1人のまま", apiName === A && roster(merged) === 1 && planMerge(merged, normalizeName).groups.length === 0);
}
{
  // 修正前の動き（HUGの出席だけから集める）だと二重になることの確認（回帰テスト）
  const d: WorkspaceData = { transportAdditions: { "2026-12-01": [A2] } };
  const oldKnown = buildKnownIndex(Object.values(d.presentByDate ?? {}).flat()); // 旧: HUGの出席だけ
  const oldName = oldKnown.get(normalizeName(A)) ?? A;
  const merged: WorkspaceData = { ...d, presentByDate: { "2026-12-02": [oldName] } };
  check("（参考）旧方式だと、同じ人が2人になる＝今回の不具合の再現", planMerge(merged, normalizeName).groups.length === 1);
}

console.log(out.join("\n"));
console.log(failed === 0 ? "\n全部 PASS" : `\n${failed}件 FAIL`);
process.exit(failed === 0 ? 0 : 1);
