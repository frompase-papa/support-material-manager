// タブレット記録（結果）の重複のまとめ方。画面と CSV の両方で使う。

/** 重複判定に必要な項目だけ（画面側の StudyEvent がこれを満たす） */
export interface FinishLike {
  type: "start" | "finish";
  studentName: string | null;
  title: string | null;
  score: number | null;
  average: number | null;
  max: number | null;
  cumulative: number | null;
  studyDate: string | null;
  eventId: string | null;
}

/** 表示名（生徒名。無ければ空） */
export function nameOf(e: { studentName: string | null }): string {
  return (e.studentName ?? "").trim();
}

/** 実在の生徒か（名前があり、数字だけでない＝動作時に混ざる番号を除外） */
export function isRealStudent(e: { studentName: string | null }): boolean {
  const n = nameOf(e);
  return n !== "" && !/^\d+$/.test(n);
}

/**
 * 結果（finish）で、実在の生徒のものだけ。同じ回の重複は1件にまとめる。
 *
 * 同じ内容が複数並ぶことがある。タブレットに拡張機能・ユーザースクリプト・
 * ブックマークレットが同時に入っていると、それぞれが同じ結果を送るため。
 * 受信API側でも1件にまとめるようにしたが、それ以前に届いたぶんが残るので
 * 表示側でもまとめる。
 *
 * まとめる基準は2つ。どちらかに当てはまれば同じ回として1件にする。
 *
 * ① ブリッジが付けた固有番号（eventId）が同じ。
 *
 * ② 同じ生徒・同じ教材・同じ点数で、**累計ポイントまで同じ**。
 *    結果画面の描画が一瞬乱れて「離れた」と誤判定されると、同じ回に別の
 *    固有番号が付いて2件届く（山中輝さんが9問になった）。固有番号だけでは
 *    これを見抜けない。
 *    本当にもう一度やったなら累計ポイントは増えるので、別件のまま残る。
 *    ★ 累計が取れていない記録と、点数が0の記録は、この基準を使わない。
 *       累計が取れていなければ区別できず、0点は累計が増えないため
 *       「0点を続けて2回やった」が1件に潰れてしまう（8問が7問に見える）。
 *       迷うときは、潰さず残す側に倒す。
 */
export function dedupeFinishes<T extends FinishLike>(events: T[]): T[] {
  const list = events.filter((e) => e.type === "finish" && isRealStudent(e));
  const seenIds = new Set<string>();
  const seenRounds = new Set<string>();
  return list.filter((e) => {
    if (e.eventId) {
      if (seenIds.has(e.eventId)) return false;
    }

    // 固有番号が無い古い記録は、内容全体で同じ回かどうかを見る
    const contentKey = [
      nameOf(e),
      e.title ?? "",
      e.score ?? "",
      e.cumulative ?? "",
      e.average ?? "",
      e.max ?? "",
      e.studyDate ?? "",
    ].join("|");

    // 累計まで取れていて、点数が0でない記録だけ、同じ回かどうかを内容でも見る
    const canCompareByContent =
      e.cumulative !== null && e.score !== null && e.score !== 0;
    if (canCompareByContent && seenRounds.has(contentKey)) return false;
    if (!e.eventId && seenRounds.has("legacy|" + contentKey)) return false;

    if (e.eventId) seenIds.add(e.eventId);
    if (canCompareByContent) seenRounds.add(contentKey);
    if (!e.eventId) seenRounds.add("legacy|" + contentKey);
    return true;
  });
}
