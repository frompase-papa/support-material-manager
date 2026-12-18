/**
 * 印刷用紙の画像（JPEG）を、A4横のPDFにまとめる。
 *
 * スマホのブラウザは @page の「A4横」を守らないことがあり、縦向きに刷って横が切れる。
 * PDFは用紙の向き・大きさ・余白をファイル自体が持つので、端末の印刷設定に左右されない。
 */

export type SheetImage = {
  jpeg: Uint8Array;
  /** 画像のピクセル数 */
  pxWidth: number;
  pxHeight: number;
  /** 紙の上での大きさ（pt） */
  ptWidth: number;
  ptHeight: number;
};

const mm = (v: number) => (v * 72) / 25.4;

// パソコンの印刷（globals.css の @page）と同じ：A4横・余白8mm
const PAGE_W = mm(297);
const PAGE_H = mm(210);
const MARGIN = mm(8);

export function buildSheetPdf(sheets: SheetImage[]): Blob {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;

  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes as Uint8Array<ArrayBuffer>);
    length += bytes.length;
  };
  const object = (id: number, dict: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${dict}\n`);
    if (stream) {
      push("stream\n");
      push(stream);
      push("\nendstream\n");
    }
    push("endobj\n");
  };

  // 1=目次、2=ページ一覧、以降は1ページにつき「ページ・描画命令・画像」の3つ
  const pageId = (i: number) => 3 + i * 3;

  push("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(
    2,
    `<< /Type /Pages /Count ${sheets.length} /Kids [${sheets.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`
  );

  sheets.forEach((sheet, i) => {
    const page = pageId(i);
    // 余白の内側に収まるように（通常は等倍）。左右は中央、上は余白ぶん空ける
    const fit = Math.min(1, (PAGE_W - MARGIN * 2) / sheet.ptWidth, (PAGE_H - MARGIN * 2) / sheet.ptHeight);
    const w = sheet.ptWidth * fit;
    const h = sheet.ptHeight * fit;
    const x = (PAGE_W - w) / 2;
    const y = PAGE_H - MARGIN - h;
    const draw = encoder.encode(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im Do Q`);

    object(
      page,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
        `/Resources << /XObject << /Im ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`
    );
    object(page + 1, `<< /Length ${draw.length} >>`, draw);
    object(
      page + 2,
      `<< /Type /XObject /Subtype /Image /Width ${sheet.pxWidth} /Height ${sheet.pxHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${sheet.jpeg.length} >>`,
      sheet.jpeg
    );
  });

  const xref = length;
  const count = offsets.length; // 0番（空き）を含む
  push(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  return new Blob(chunks, { type: "application/pdf" });
}
