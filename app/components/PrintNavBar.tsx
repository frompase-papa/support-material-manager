"use client";

import Link from "next/link";
import { useState } from "react";

/**
 * 印刷プレビュー上部の操作バー。ボタンは4つに統一する:
 *   本日のカリキュラム / タブレット記録（トップ） / 翌日準備 / 印刷
 * （プレビューを閉じるのは「翌日準備」＝一つ前の画面に戻る、で兼ねる）
 */
export function PrintNavBar({
  onPrep,
  extra,
}: {
  /** 翌日準備へ戻る（印刷プレビューを閉じる） */
  onPrep: () => void;
  /** 倍率表示など、ボタン以外の補足 */
  extra?: React.ReactNode;
}) {
  const [hint, setHint] = useState(false);

  /**
   * 印刷を開く。iPhone / iPad では window.print() が何も起きないことがある
   * （Chrome など Safari 以外、ホーム画面から開いたアプリ）。
   * 印刷の開始イベントが来なければ、共有メニューからの印刷方法を案内する。
   */
  const handlePrint = () => {
    setHint(false);
    let started = false;
    const mark = () => {
      started = true;
    };
    window.addEventListener("beforeprint", mark, { once: true });
    try {
      window.print();
    } catch {
      try {
        document.execCommand("print", false);
      } catch {
        /* 何もしない（下で案内を出す） */
      }
    }
    window.setTimeout(() => {
      window.removeEventListener("beforeprint", mark);
      if (!started) setHint(true);
    }, 1200);
  };

  const nav =
    "rounded-lg border border-white/60 px-4 py-2 text-sm font-bold text-white hover:bg-white/10";
  return (
    <div className="ml-auto flex flex-wrap items-center gap-2">
      <Link href="/curriculum" className={nav}>
        📅 本日のカリキュラム
      </Link>
      {extra}
      <Link href="/" className={nav}>
        📊 タブレット記録
      </Link>
      <button type="button" onClick={onPrep} className={nav}>
        📋 翌日準備
      </button>
      <button
        type="button"
        onClick={handlePrint}
        style={{ touchAction: "manipulation" }}
        className="rounded-lg bg-white px-5 py-2 text-sm font-bold text-zinc-900 hover:bg-zinc-100"
      >
        🖨 印刷
      </button>
      {hint && (
        <p className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          印刷画面が開きませんでした。iPhone / iPad では、Safari でこのページを開き、
          画面下の共有ボタン（□↑）→「プリント」を選んでください。
          （Chrome やホーム画面から開いている場合は、Safari で開き直してください）
        </p>
      )}
    </div>
  );
}
