"use client";

import { useEffect, useMemo, useState } from "react";
import {
  TYPE_OPTIONS,
  type Student,
  type StudentType,
} from "@/app/lib/students";
import { MAX_PRINT_COUNT, type StudentStudy } from "@/app/lib/teachingMaterials";
import { normalizeName } from "@/app/lib/nameMatch";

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
  onClose,
}: {
  students: Student[];
  getStudy: (studentId: string) => StudentStudy;
  hasStudySetting: (studentId: string) => boolean;
  onChangeType: (studentId: string, type: StudentType) => void;
  onChangeStudy: (studentId: string, study: StudentStudy) => Promise<string | null>;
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

  // 表記が少し違うだけの「同じ生徒」が2人以上並んでいないか（児童名がそのままIDのため起きる）。
  // 隠さずに知らせる。直し方は、整理スクリプト（scripts/merge-duplicate-students.ts）の説明を参照
  const possibleDuplicates = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const s of students) {
      const k = normalizeName(s.name);
      groups.set(k, [...(groups.get(k) ?? []), s.name]);
    }
    return [...groups.values()].filter((names) => names.length > 1);
  }, [students]);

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

        {possibleDuplicates.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200" role="alert">
            <p className="font-bold">同じ生徒が、表記の違いで2人出ている可能性があります</p>
            <ul className="mt-1 list-disc pl-4">
              {possibleDuplicates.map((names) => (
                <li key={names.join("|")}>{names.map((n) => `「${n}」`).join(" と ")}</li>
              ))}
            </ul>
            <p className="mt-1">どちらか一方を消さず、そのままにしてください。管理者が、記録を失わないように1人にまとめます。</p>
          </div>
        )}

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
              {errors[s.id] && <p className="w-full text-xs text-red-600">{errors[s.id]}</p>}
            </li>
          ))}
        </ul>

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
