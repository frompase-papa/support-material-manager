"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AttendanceStore } from "@/app/hooks/useAttendanceStore";
import { formatFullDate, toDateKey } from "@/app/lib/date";
import { normalizeName } from "@/app/lib/nameMatch";
import { getWorkspaceId } from "@/app/lib/firebase";
import { PrintNavBar } from "@/app/components/PrintNavBar";

/**
 * 翌日準備のホワイトボード用シート（A4横1枚）。
 *   snack  … おやつ確認表（その日来る全員の名前。「済」「OT」は印刷後に手で貼る）
 *   leave  … 17じ／18じ表（帰りの送り出発時刻ごと。苗字は漢字・名前はひらがな）
 *   bottle … 水筒の名前一覧（送りの時刻が16:30の子と17:30の子を、見出しで分けて並べる）
 *
 * 印刷の仕組み（body直下に出す・用紙サイズ）は DayPrintSheet と同じ。
 * globals.css の #day-print-portal / #day-print-sheet をそのまま使う。
 */

export type PrepKind = "snack" | "leave" | "bottle";

type PlanChild = { name: string; furigana: string; leaveTime: string | null };

// A4横（297×210mm）から余白8mmを引いた印刷可能領域。高さは端数で2枚目に送られないよう1mm余裕を持たせる
const SHEET_W_MM = 281;
const SHEET_H_MM = 193;

/** 水筒表の見出しにする送りの時刻 */
const BOTTLE_TIMES = ["16:30", "17:30"];

/** "6:30" → "06:30" にそろえて比べやすくする */
const padTime = (t: string) => t.replace(/^(\d):/, "0$1:");

export const PREP_TITLE: Record<PrepKind, string> = {
  snack: "おやつ確認表",
  leave: "帰りの送り出発（17じ・18じ）",
  bottle: "水筒の名前一覧",
};

// 時刻の列の見出し色（17じ=ピンク、18じ=青 の見慣れた並びに合わせる）
const COLUMN_COLORS = ["#f9a8d4", "#93c5fd", "#fde68a", "#86efac", "#c4b5fd"];

const ja = (a: string, b: string) => a.localeCompare(b, "ja");

/**
 * ボードの表記（「山本 なつめ」）に合わせる。苗字は漢字、名前はひらがな。
 * 苗字・名前は空白（半角・全角）で分けてある前提。分けられないときは、ふりがな→漢字名の順で出す
 */
function boardName(c: PlanChild): string {
  const split = (v: string) => v.trim().split(/[\s　]+/).filter(Boolean);
  const kanji = split(c.name);
  const kana = split(c.furigana);
  if (kanji.length >= 2 && kana.length >= 2) return `${kanji[0]} ${kana.slice(1).join("")}`;
  return c.furigana ? kana.join(" ") : c.name;
}

/**
 * 1枚に収まる範囲でいちばん大きい文字（pt）。
 * rows … いちばん長い列の行数 ／ cols … 横に並べる列の数 ／ headPt … 列の見出しの高さ（pt）
 * 高さ：印刷領域193mm − 表題（約18mm）− 見出し − 余白 を、行数で割る。1行 ≒ 文字×1.25 + 余白8pt
 * 幅：名前は最長でも7文字ほどなので、列の幅に収まる大きさで頭打ちにする
 */
function fontPt(rows: number, cols: number, headPt: number): number {
  const availPt = (SHEET_H_MM - 22) * 2.835 - headPt;
  // 1行の高さのうち文字が使うのは約62%。残りは前後の生徒との余白（行は用紙の高さいっぱいに均等に広げる）
  const byHeight = (availPt / Math.max(rows, 1)) * 0.62;
  const colPt = (SHEET_W_MM * 2.835 - (cols - 1) * 18) / cols;
  const byWidth = colPt / 7.5;
  return Math.floor(Math.max(12, Math.min(48, byHeight, byWidth)));
}

export function PrepPrintPage({
  kind,
  store,
  date,
}: {
  kind: PrepKind;
  store: AttendanceStore;
  date: Date;
}) {
  const dateKey = toDateKey(date);

  // おやつ表：支援アプリの出席（休みを反映済み）
  const snackNames = useMemo(
    () => store.getForDate(date).map((i) => i.student.name).sort(ja),
    [store, date]
  );

  // 17じ/18じ表：送迎アプリから取る
  const [plan, setPlan] = useState<PlanChild[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (kind === "snack") return;
    let cancelled = false;
    fetch(`/api/day-plan?date=${dateKey}&workspace=${encodeURIComponent(getWorkspaceId())}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !json?.ok) {
          setError(json?.error ?? "送迎アプリの情報を取得できませんでした。");
          return;
        }
        setPlan(json.children as PlanChild[]);
      })
      .catch(() => {
        if (!cancelled) setError("送迎アプリの情報を取得できませんでした。");
      });
    return () => {
      cancelled = true;
    };
  }, [kind, dateKey]);

  // 支援アプリの画面で付けた「休み」も反映する（送迎アプリ側だけでは分からないため）
  const visiblePlan = useMemo(() => {
    if (!plan) return null;
    const absent = new Set(store.getAbsentNamesOnDate(date).map(normalizeName));
    return plan.filter((c) => !absent.has(normalizeName(c.name)));
  }, [plan, store, date]);

  const columns = useMemo(() => {
    if (!visiblePlan) return [];
    const byTime = (a: PlanChild, b: PlanChild) =>
      (a.leaveTime ?? "").localeCompare(b.leaveTime ?? "") || ja(a.furigana || a.name, b.furigana || b.name);

    // 水筒表：16:30 と 17:30 を必ず2列で出す（見出しで分ける）。他の時刻の子は取りこぼさないよう最後の列に
    if (kind === "bottle") {
      const cols = BOTTLE_TIMES.map((t) => ({
        label: `${t} 送り`,
        kids: visiblePlan.filter((c) => c.leaveTime && padTime(c.leaveTime) === t).sort(byTime),
        showTime: false,
      }));
      const others = visiblePlan
        .filter((c) => !c.leaveTime || !BOTTLE_TIMES.includes(padTime(c.leaveTime)))
        .sort(byTime);
      return others.length > 0 ? [...cols, { label: "その他の時刻", kids: others, showTime: true }] : cols;
    }

    const byHour = new Map<string, PlanChild[]>();
    for (const c of visiblePlan) {
      const h = c.leaveTime ? String(Number(c.leaveTime.split(":")[0])) : "";
      byHour.set(h, [...(byHour.get(h) ?? []), c]);
    }
    return [...byHour.entries()]
      .sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : Number(a) - Number(b)))
      .map(([hour, kids]) => ({
        label: hour === "" ? "時刻なし" : `${hour}じ`,
        kids: kids.sort(byTime),
        showTime: false,
      }));
  }, [visiblePlan, kind]);

  const title = PREP_TITLE[kind];
  const maxRows =
    kind === "snack" ? Math.ceil(snackNames.length / 2) : Math.max(0, ...columns.map((c) => c.kids.length));
  // 水筒表の見出し（22pt＋余白）／ 17じ表の見出し（20pt＋余白）／ おやつ表は見出しなし
  const pt = fontPt(maxRows, kind === "snack" ? 2 : Math.max(columns.length, 1), kind === "snack" ? 0 : 40);

  return (
    <>
      {kind !== "snack" && error && (
        <div className="mx-auto mb-3 max-w-[281mm] rounded-lg bg-amber-100 px-4 py-2 text-sm text-amber-900 print:hidden">
          ⚠ {error}
        </div>
      )}

      <div
        data-sheet="1"
        className="day-print-sheet mx-auto bg-white text-black shadow-2xl print:shadow-none"
        style={{ width: `${SHEET_W_MM}mm`, height: `${SHEET_H_MM}mm` }}
      >
        <div className="flex h-full flex-col overflow-hidden">
          <div className="mb-2 flex shrink-0 items-baseline gap-4 border-b-4 border-black pb-1">
            <h1 className="text-[24pt] font-bold leading-none">{formatFullDate(date)}</h1>
            <span className="text-[16pt] font-semibold">{title}</span>
            <span className="ml-auto text-right text-[11pt] leading-tight">
              {kind === "snack" ? `${snackNames.length} 名` : visiblePlan ? `${visiblePlan.length} 名` : ""}
            </span>
          </div>

          {kind === "snack" ? (
            snackNames.length === 0 ? (
              <p className="pt-10 text-center text-[18pt]">この日の出席予定はありません。</p>
            ) : (
              <ul
                className="grid min-h-0 flex-1 grid-cols-2 gap-x-10 pt-1"
                style={{ fontSize: `${pt}pt`, gridTemplateRows: `repeat(${maxRows}, minmax(0, 1fr))`, gridAutoFlow: "row" }}
              >
                {snackNames.map((n) => (
                  <li key={n} className="flex items-center border-b-2 border-dotted border-black/40 font-bold leading-tight">
                    {n}
                  </li>
                ))}
              </ul>
            )
          ) : !plan && !error ? (
            <p className="pt-10 text-center text-[18pt]">読み込み中…</p>
          ) : columns.length === 0 ? (
            <p className="pt-10 text-center text-[18pt]">この日の送迎の予定はありません。</p>
          ) : (
            <div
              className="grid min-h-0 flex-1 gap-4"
              style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
            >
              {columns.map((col, i) => (
                <section key={col.label} className="flex min-h-0 flex-col">
                  <h2
                    className="mb-1 inline-block px-5 py-1 text-[22pt] font-bold leading-tight"
                    style={{ backgroundColor: COLUMN_COLORS[i % COLUMN_COLORS.length] }}
                  >
                    {col.label}
                    {kind === "bottle" && (
                      <span className="ml-3 text-[14pt] font-semibold">{col.kids.length}名</span>
                    )}
                  </h2>
                  <ul
                    className="grid min-h-0 flex-1"
                    style={{ fontSize: `${pt}pt`, gridTemplateRows: `repeat(${maxRows}, minmax(0, 1fr))` }}
                  >
                    {col.kids.length === 0 && <li className="flex items-center font-bold text-black/50">－</li>}
                    {col.kids.map((k) => (
                      <li key={k.name} className="flex items-center border-b-2 border-dotted border-black/40 font-bold leading-tight">
                        <span>
                        {boardName(k)}
                        {col.showTime && (
                          <span className="ml-2 text-[0.5em] font-normal">{k.leaveTime ?? "時刻なし"}</span>
                        )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function PrepPrintSheet({
  kind,
  store,
  date,
  onClose,
}: {
  kind: PrepKind;
  store: AttendanceStore;
  date: Date;
  onClose: () => void;
}) {
  if (typeof document === "undefined") return null;
  const title = PREP_TITLE[kind];

  return createPortal(
    <div id="day-print-portal" className="fixed inset-0 z-50 overflow-auto bg-zinc-700/90 p-4">
      <div className="mx-auto mb-4 flex max-w-[281mm] flex-wrap items-center gap-3 print:hidden">
        <h2 className="text-lg font-bold text-white">{title}（A4横 印刷プレビュー）</h2>
        <PrintNavBar onPrep={onClose} />
      </div>
      <p className="mx-auto mb-3 max-w-[281mm] text-xs text-white/80 print:hidden">
        印刷の設定で用紙サイズを「A4」、倍率を「100%（既定）」にしてください。
        {kind === "snack" && "「済」「OT」などの印は印刷しません。当日、実施してから貼ってください。"}
      </p>
      <PrepPrintPage kind={kind} store={store} date={date} />
    </div>,
    document.body
  );
}
