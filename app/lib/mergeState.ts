// クラウド保存時のマージ処理。
//
// 複数のPCが同じ workspace を共有しているため、保存のたびに
// 「今のクラウドの内容」と「この端末の内容」を突き合わせる必要がある。
// ロジックだけを切り出して、単体で検証できるようにしてある。

import type { Material } from "@/app/lib/attendance";
import type { StudentType } from "@/app/lib/students";
import {
  DEFAULT_TEACHING_MATERIALS,
  type StudentStudy,
  type TeachingMaterial,
} from "@/app/lib/teachingMaterials";
import type { SupportProgram } from "@/app/lib/supportPrograms";

/** クラウド／localStorage に保存する状態 */
export interface PersistedState {
  typeById: Record<string, StudentType>;
  overrides: Record<string, Material>;
  presentByDate: Record<string, string[]>;
  absentByDate: Record<string, string[]>;
  materials: TeachingMaterial[];
  assignments: Record<string, string[]>; // recordId -> 教材id[]
  notes: Record<string, string>; // studentId -> 支援メモ
  /** カリキュラムアセスメントシート（Googleスプレッドシート等）のURL */
  assessmentUrl: string;
  /** 専門支援マスタ */
  supportPrograms: SupportProgram[];
  /** 専門支援の割り当て recordId -> 専門支援id[] */
  supportAssignments: Record<string, string[]>;
  /**
   * 送迎管理アプリ側で「お休み」になった児童。dateKey -> 児童名[]
   *
   * 月のカレンダー取込（presentByDate）とは別に持つ。同じ場所に書くと
   *   ・月を取り込み直すと消える
   *   ・画面を開いている端末の保存で上書きされる
   * ため、送迎アプリを正とする休みが保てない。
   * この欄は送迎アプリからのみ書き、画面側は読むだけにする。
   */
  transportAbsences: Record<string, string[]>;
  /**
   * 送迎管理アプリ側で「来る」になっている児童。dateKey -> 児童名[]
   *
   * 月の予定に無い追加利用の子を出すために使う。transportAbsences と同じ理由で
   * presentByDate とは別の欄に持つ。
   */
  transportAdditions: Record<string, string[]>;
  /**
   * この支援アプリの画面で「休み」にした児童。dateKey -> 児童名[]
   *
   * 送迎アプリからの同期は transportAbsences / transportAdditions だけを置き換えるので、
   * 画面での操作は別の欄に持つ（同期で消えない）。画面での操作は送迎アプリの内容より優先する。
   */
  supportAbsences: Record<string, string[]>;
  /** この支援アプリの画面で「出席を追加」した児童。dateKey -> 児童名[] */
  supportAdditions: Record<string, string[]>;
  /**
   * 生徒ごとの学習設定（SSTの有無・プリント枚数）。児童名 -> 設定
   *
   * 以前はここに保存していたが、画面の保存で消されるため、今は workspace ドキュメントの
   * 別の欄（studentStudy）に置いている。ここは古いデータを読むときのためだけに残す。
   */
  studentStudy?: Record<string, StudentStudy>;
  /**
   * 支援進行ボードの記録担当。recordId（児童名_日付）-> 職員名。
   * 決めていない生徒は入れない（お迎え担当が初期値）。
   */
  floorRecorders?: Record<string, string>;
  /** 記録をしない職員（ドライバー・パートなど）の名前。日付に関係なく続く設定 */
  floorNonRecorders?: string[];
  /**
   * 「生徒設定」で削除した生徒の名前。重複して出てくる生徒を消すために使う。
   * 月の取込み直しや送迎アプリの同期で同じ名前が戻ってきても出さない。
   */
  hiddenStudents?: string[];
}


/** null/空配列/空オブジェクト/空文字 を「空」とみなす */
export function isEmptyVal(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "string") return v.trim() === "";
  if (typeof v === "object") return Object.keys(v).length === 0;
  return false;
}

/**
 * 保存時の安全マージ。
 *
 * @param trustLocal
 *   クラウドの内容を実際に受け取れているか。
 *   - true  … この端末はクラウドの最新を読んだうえで編集している。
 *             **「全部消した」も利用者の意思**なので、ローカルをそのまま正とする。
 *   - false … まだ読めていない（オフライン・読み取りエラー等）。
 *             空のローカルでクラウドを消してしまわないよう、クラウド側を残す。
 *
 * trustLocal を入れる前は、0件になった時点で必ずクラウドが復活していたため、
 * 「教材マスタの最後の1件が削除できない」状態になっていた。
 */
export function mergePreferNonEmpty(
  cloud: Partial<PersistedState>,
  local: PersistedState,
  trustLocal: boolean
): PersistedState {
  const pick = <T>(l: T, c: T | undefined): T =>
    trustLocal || !isEmptyVal(l) || isEmptyVal(c) ? l : (c as T);

  // 教材マスタは初期値がダミー（非空）なので通常のガードでは守れない。
  // クラウド未読の端末が「未変更の初期ダミー」でカスタム教材を上書きするのを防ぐ。
  const localMatUntouched =
    local.materials === DEFAULT_TEACHING_MATERIALS ||
    isEmptyVal(local.materials);
  const materials =
    !trustLocal && localMatUntouched && !isEmptyVal(cloud.materials)
      ? (cloud.materials as TeachingMaterial[])
      : local.materials;

  return {
    typeById: pick(local.typeById, cloud.typeById),
    overrides: pick(local.overrides, cloud.overrides),
    presentByDate: pick(local.presentByDate, cloud.presentByDate),
    absentByDate: pick(local.absentByDate, cloud.absentByDate),
    materials,
    assignments: pick(local.assignments, cloud.assignments),
    notes: pick(local.notes, cloud.notes),
    assessmentUrl: pick(local.assessmentUrl, cloud.assessmentUrl),
    supportPrograms: pick(local.supportPrograms, cloud.supportPrograms),
    supportAssignments: pick(local.supportAssignments, cloud.supportAssignments),
    transportAbsences: pick(local.transportAbsences, cloud.transportAbsences),
    transportAdditions: pick(local.transportAdditions, cloud.transportAdditions),
    supportAbsences: pick(local.supportAbsences ?? {}, cloud.supportAbsences),
    supportAdditions: pick(local.supportAdditions ?? {}, cloud.supportAdditions),
    floorRecorders: pick(local.floorRecorders ?? {}, cloud.floorRecorders),
    floorNonRecorders: pick(local.floorNonRecorders ?? [], cloud.floorNonRecorders),
    hiddenStudents: pick(local.hiddenStudents ?? [], cloud.hiddenStudents),
  };
}
