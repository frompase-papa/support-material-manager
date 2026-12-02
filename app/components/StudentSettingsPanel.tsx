"use client";

import { useEffect, useState } from "react";
import {
  TYPE_OPTIONS,
  type Student,
  type StudentType,
} from "@/app/lib/students";
import { MAX_PRINT_COUNT, type StudentStudy } from "@/app/lib/teachingMaterials";

/**
 * 生徒の提供形態（交互提供 / カリキュラム固定）と、SSTの有無・プリント枚数を変更する設定モーダル。
 * SST・枚数はここが正。保存すると送迎アプリにも知らせる（向こうのカレンダー表示に使う）。
 */
export function StudentSettingsPanel({
  students,
  getStudy,
  hasStudySetting,
  onChangeType,
  onChangeStudy,
  onDelete,
  hiddenStudents,
  onRestore,
  onClose,
}: {
  students: Student[];
  getStudy: (studentId: string) => StudentStudy;
  hasStudySetting: (studentId: string) => boolean;
  onChangeType: (studentId: string, type: StudentType) => void;
  onChangeStudy: (studentId: string, study: StudentStudy) => Promise<string | null>;
  onDelete: (studentId: string) => void;
  hiddenStudents: string[];
  onRestore: (studentId: string) => void;
  onClose: () => void;
}) {
  // 保存に失敗したときのメッセージ（生徒ごと）
  const [errors, setErrors] = useState<Record<string, string>>({});
  const changeStudy = async (studentId: string, study: StudentStudy) => {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
    const err = await onChangeStudy(studentId, study);
    if (err) setErrors((prev) => ({ ...prev, [studentId]: err }));
  };

  // Esc キーで閉じる
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="生徒設定"
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">生徒設定 ／ 提供形態</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            ✕
          </button>
        </div>

        <p className="mb-4 text-xs text-zinc-500 dark:text-zinc-400">
          各生徒の提供形態を変更できます。「交互提供」は前回実績の反対を自動でセットし、
          「カリキュラム固定」は原則カリキュラムを提供します。
          SSTの有無とプリント枚数もここで変えます。選ぶとすぐ保存され、教材選定・印刷・送迎アプリのカレンダーに反映されます。
        </p>

        <ul className="flex flex-col gap-3">
          {students.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="font-medium">{s.name}</span>
                {s.grade && (
                  <span className="text-xs text-zinc-400">{s.grade}</span>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <select
                  value={getStudy(s.id).hasSST ? "1" : "0"}
                  onChange={(e) => changeStudy(s.id, { ...getStudy(s.id), hasSST: e.target.value === "1" })}
                  aria-label={`${s.name}のSST`}
                  className="rounded-md border border-zinc-300 bg-white px-1.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="1">SSTあり</option>
                  <option value="0">SSTなし</option>
                </select>
                <select
                  value={String(getStudy(s.id).printCount)}
                  onChange={(e) => changeStudy(s.id, { ...getStudy(s.id), printCount: Number(e.target.value) })}
                  aria-label={`${s.name}のプリント枚数`}
                  className="rounded-md border border-zinc-300 bg-white px-1.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                >
                  {Array.from({ length: MAX_PRINT_COUNT }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>{n}枚</option>
                  ))}
                </select>
                {!hasStudySetting(s.id) && <span className="text-zinc-400">（未設定）</span>}
              </div>

              <div className="inline-flex overflow-hidden rounded-lg border border-zinc-300 dark:border-zinc-700">
                {TYPE_OPTIONS.map((opt, i) => {
                  const active = s.type === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onChangeType(s.id, opt.value)}
                      aria-pressed={active}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                        i > 0
                          ? "border-l border-zinc-300 dark:border-zinc-700"
                          : ""
                      } ${
                        active
                          ? "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900"
                          : "bg-white text-zinc-600 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      `「${s.name}」を生徒の一覧から削除します。\n（重複している生徒を消す用です。出席の記録や休みの表示からも外れ、月の取込みをやり直しても出てきません。下の「削除した生徒」から元に戻せます）\n\nよろしいですか？`
                    )
                  )
                    onDelete(s.id);
                }}
                className="ml-auto rounded-md border border-red-200 px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:border-red-900 dark:hover:bg-red-950"
              >
                削除
              </button>
              {errors[s.id] && <p className="w-full text-xs text-red-600">{errors[s.id]}</p>}
            </li>
          ))}
        </ul>

        {hiddenStudents.length > 0 && (
          <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <h3 className="mb-2 text-sm font-bold">削除した生徒</h3>
            <ul className="flex flex-col gap-2">
              {hiddenStudents.map((name) => (
                <li key={name} className="flex items-center justify-between text-sm">
                  <span className="text-zinc-500">{name}</span>
                  <button
                    type="button"
                    onClick={() => onRestore(name)}
                    className="rounded-md border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    元に戻す
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-5 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
