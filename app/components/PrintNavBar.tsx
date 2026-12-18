"use client";

import Link from "next/link";
import { useState } from "react";
import { buildSheetPdf, type SheetImage } from "@/app/lib/sheetPdf";

/**
 * 印刷プレビュー上部の操作バー。ボタンは4つに統一する:
 *   本日のカリキュラム / タブレット記録（トップ） / 翌日準備 / 印刷
 * （プレビューを閉じるのは「翌日準備」＝一つ前の画面に戻る、で兼ねる）
 */
/** スマホ・タブレットは、ブラウザの印刷だと横が切れるのでPDFを作る */
function isMobile(): boolean {
  const ua = navigator.userAgent;
  return (
    /iPhone|iPad|iPod|Android/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  );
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
  const [pdf, setPdf] = useState<{ file: File; url: string; pages: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /** スマホ用：用紙を画像にして、A4横のPDFにまとめる */
  const makePdf = async () => {
    const sheets = Array.from(
      document.querySelectorAll<HTMLElement>(".day-print-sheet, #week-print-sheet")
    );
    if (sheets.some((el) => el.textContent?.includes("読み込み中"))) {
      setError("まだ読み込み中の表があります。表示されてから、もう一度「印刷」を押してください。");
      return;
    }
    setBusy(true);
    try {
      const { toJpeg } = await import("html-to-image");
      const images: SheetImage[] = [];
      for (const el of sheets) {
        const width = el.offsetWidth;
        const height = el.offsetHeight;
        const pixelRatio = 2.5;
        const url = await toJpeg(el, {
          pixelRatio,
          quality: 0.92,
          backgroundColor: "#ffffff",
          style: { boxShadow: "none", margin: "0" },
        });
        const jpeg = new Uint8Array(await (await fetch(url)).arrayBuffer());
        const img = new Image();
        img.src = url;
        await img.decode();
        images.push({
          jpeg,
          pxWidth: img.naturalWidth,
          pxHeight: img.naturalHeight,
          // CSSの1px = 0.75pt。画面の用紙と同じ実寸で載せる
          ptWidth: width * 0.75,
          ptHeight: height * 0.75,
        });
      }
      if (images.length === 0) throw new Error("no sheet");
      const file = new File([buildSheetPdf(images)], "印刷用.pdf", { type: "application/pdf" });
      setPdf({ file, url: URL.createObjectURL(file), pages: images.length });
    } catch {
      setError("印刷用のPDFを作れませんでした。画面を開き直して、もう一度試してください。");
    } finally {
      setBusy(false);
    }
  };

  /** 共有メニューを開く（タップ直後でないと開けないので、PDF作成とは別のボタンにしている） */
  const sharePdf = async () => {
    if (!pdf) return;
    setError("");
    try {
      await navigator.share({ files: [pdf.file] });
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError("共有メニューを開けませんでした。「PDFを開く」から印刷してください。");
      }
    }
  };

  const handlePrint = () => {
    setError("");
    if (pdf) URL.revokeObjectURL(pdf.url);
    setPdf(null);
    if (isMobile()) {
      void makePdf();
      return;
    }
    window.print();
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
        disabled={busy}
        style={{ touchAction: "manipulation" }}
        className="rounded-lg bg-white px-5 py-2 text-sm font-bold text-zinc-900 hover:bg-zinc-100"
      >
        🖨 印刷
      </button>
      {busy && (
        <p className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          印刷用のPDFを作っています…
        </p>
      )}
      {pdf && (
        <div className="w-full rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-900">
          <p className="mb-2">
            A4横のPDFができました（{pdf.pages}枚）。下のボタン →「プリント」を選んでください。
            用紙は A4 を選びます。
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={sharePdf}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-bold text-white"
              style={{ touchAction: "manipulation" }}
            >
              📤 印刷に進む（共有メニュー）
            </button>
            <a href={pdf.url} download="印刷用.pdf" className="text-sm font-bold underline">
              PDFを開く・保存
            </a>
          </div>
        </div>
      )}
      {error && (
        <p className="w-full rounded-lg bg-red-100 px-3 py-2 text-xs text-red-900">{error}</p>
      )}
    </div>
  );
}
