"use client";

import Link from "next/link";
import { useState } from "react";

/**
 * 印刷プレビュー上部の操作バー。ボタンは4つに統一する:
 *   本日のカリキュラム / タブレット記録（トップ） / 翌日準備 / 印刷
 * （プレビューを閉じるのは「翌日準備」＝一つ前の画面に戻る、で兼ねる）
 */
/** ホーム画面から開いたアプリ（iOS）。ここでは window.print() が働かない */
function isStandalone(): boolean {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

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
  const [files, setFiles] = useState<File[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareError, setShareError] = useState("");

  /** ホーム画面のアプリ用：用紙を画像にして、共有メニュー（→プリント）へ渡す */
  const makeImages = async () => {
    setBusy(true);
    setShareError("");
    try {
      const { toPng } = await import("html-to-image");
      const sheets = Array.from(
        document.querySelectorAll<HTMLElement>(".day-print-sheet, #week-print-sheet")
      );
      const out: File[] = [];
      for (let i = 0; i < sheets.length; i++) {
        const url = await toPng(sheets[i], {
          pixelRatio: 2,
          backgroundColor: "#ffffff",
          style: { boxShadow: "none", margin: "0" },
        });
        const blob = await (await fetch(url)).blob();
        out.push(new File([blob], `印刷用${i + 1}.png`, { type: "image/png" }));
      }
      if (out.length === 0) throw new Error("no sheet");
      setFiles(out);
    } catch {
      setShareError("印刷用の画像を作れませんでした。Safari で開いて試してください。");
    } finally {
      setBusy(false);
    }
  };

  /** 共有メニューを開く（タップ直後でないと開けないので、画像作成とは別のボタンにしている） */
  const shareImages = async () => {
    if (!files) return;
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setShareError("共有メニューを開けませんでした。Safari で開いて試してください。");
      }
    }
  };

  /**
   * 印刷を開く。iPhone / iPad では window.print() が何も起きないことがある
   * （Chrome など Safari 以外、ホーム画面から開いたアプリ）。
   * 印刷の開始イベントが来なければ、共有メニューからの印刷方法を案内する。
   */
  const handlePrint = () => {
    setHint(false);
    setFiles(null);
    if (isIos() && isStandalone()) {
      void makeImages();
      return;
    }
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
      // iPhone / iPad は印刷画面が出たか外から確かめにくいので、タップのたびに代わりの手順も出す
      if (!started || isIos()) setHint(true);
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
      {busy && (
        <p className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          印刷用の画像を作っています…
        </p>
      )}
      {files && (
        <div className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          <p className="mb-2">
            印刷用の画像ができました（{files.length}枚）。下のボタン →「プリント」を選んでください。
            用紙は A4 を選びます。
          </p>
          <button
            type="button"
            onClick={shareImages}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-bold text-white"
            style={{ touchAction: "manipulation" }}
          >
            📤 共有メニューを開く（→プリント）
          </button>
        </div>
      )}
      {shareError && (
        <p className="w-full rounded-lg bg-red-100 px-3 py-2 text-xs text-red-900">{shareError}</p>
      )}
      {hint && (
        <p className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          印刷画面が開かないときは、共有ボタン（□↑）→「プリント」を選んでください。
          この画面のまま印刷できます。それでも出ないときは、Safari でこのページを開き直してください。
        </p>
      )}
    </div>
  );
}
