"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";
import { DEFAULT_ASSESSMENT_URLS, db, getWorkspaceId } from "@/app/lib/firebase";
import {
  DEFAULT_STUDENT_TYPE,
  colorForName,
  type Student,
  type StudentType,
} from "@/app/lib/students";
import {
  makeRecordId,
  resolveAttendance,
  type AttendanceRecord,
  type Material,
  type ResolvedAttendance,
} from "@/app/lib/attendance";
import {
  DEFAULT_TEACHING_MATERIALS,
  MAX_PRINT_COUNT,
  newMaterialId,
  studyOf,
  type StudentStudy,
  type TeachingMaterial,
} from "@/app/lib/teachingMaterials";
import {
  newSupportProgramId,
  type SupportProgram,
} from "@/app/lib/supportPrograms";
import {
  mergePreferNonEmpty,
  type PersistedState,
} from "@/app/lib/mergeState";
import { toDateKey } from "@/app/lib/date";
import type { ParsedMonth } from "@/app/lib/hugImport";

/** 旧ローカル保存キー（端末→クラウド移行の読み出し元） */
const LOCAL_BACKUP_KEY = "sm_attendance_v2";
/** 移行済みフラグ（一度移行したら案内を出さない） */
const MIGRATED_FLAG_KEY = "sm_migrated_to_cloud";

function makeClientId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** 日付ごとの名簿リストを統合（同じ日は名前をユニオン） */
function mergeDateLists(
  base: Record<string, string[]>,
  add: Record<string, string[]>
): Record<string, string[]> {
  const next: Record<string, string[]> = { ...base };
  for (const [date, list] of Object.entries(add)) {
    const set = new Set(next[date] ?? []);
    list.forEach((x) => set.add(x));
    next[date] = [...set];
  }
  return next;
}

export interface ImportResult {
  days: number;
  present: number;
  students: number;
}

export interface AttendanceStore {
  hydrated: boolean;
  hasData: boolean;
  students: Student[];
  importedMonths: string[];

  /** この端末にローカル保存された旧データがあるか（クラウド移行の案内用） */
  localBackupAvailable: boolean;
  /** 端末のローカルデータで上書き移行する（クラウドを置き換え） */
  migrateFromLocalStorage: () => boolean;
  /** 端末のローカルデータをクラウドに統合する（何も消さずに足し合わせ） */
  mergeFromLocalStorage: () => boolean;

  getForDate: (date: Date) => ResolvedAttendance[];
  getAbsentNamesOnDate: (date: Date) => string[];
  countPendingOnDate: (date: Date) => number;
  getUnattendedStudents: (date: Date) => Student[];

  setStudentType: (studentId: string, type: StudentType) => void;
  /** 重複などの生徒を一覧から削除する（出席・休みからも外す。同じ名前が取込みで戻っても出さない） */
  deleteStudent: (studentId: string) => void;
  /** 削除した生徒の名前 */
  hiddenStudents: string[];
  /** 削除した生徒を元に戻す */
  restoreStudent: (studentId: string) => void;
  /** 生徒のSSTの有無・プリント枚数（生徒設定で決める。未設定なら「SSTあり・3枚」） */
  getStudy: (studentId: string) => StudentStudy;
  /** その生徒のSST・枚数が設定済みか（未設定なら getStudy は既定の「SSTあり・3枚」） */
  hasStudySetting: (studentId: string) => boolean;
  /** 生徒設定でSSTの有無・プリント枚数を変える。保存後に送迎アプリにも知らせる。失敗したらエラー文を返す */
  setStudy: (studentId: string, study: StudentStudy) => Promise<string | null>;
  setMaterial: (studentId: string, date: Date, material: Material) => void;
  clearMaterial: (studentId: string, date: Date) => void;
  addAttendance: (studentId: string, date: Date) => void;
  removeAttendance: (studentId: string, date: Date) => void;

  importMonth: (parsed: ParsedMonth) => ImportResult;
  clearMonth: (year: number, month: number) => void;
  clearAll: () => void;

  // 教材マスタ
  materials: TeachingMaterial[];
  getMaterialById: (id: string) => TeachingMaterial | undefined;
  addMaterial: (input: Omit<TeachingMaterial, "id">) => void;
  updateMaterial: (id: string, patch: Partial<Omit<TeachingMaterial, "id">>) => void;
  deleteMaterial: (id: string) => void;
  /** 教材を取り込んで既存に統合（同じ内容は重複させない）。追加件数を返す。 */
  importMaterials: (incoming: TeachingMaterial[]) => number;

  // 教材の割り当て（本日の提供教材、最大3）
  getAssignedMaterialIds: (studentId: string, date: Date) => string[];
  addAssignment: (studentId: string, date: Date, materialId: string) => void;
  removeAssignment: (studentId: string, date: Date, materialId: string) => void;

  // 支援情報メモ
  getNote: (studentId: string) => string;
  setNote: (studentId: string, text: string) => void;

  // カリキュラムアセスメントシート（教室ごとにURLが異なるので登録制）
  assessmentUrl: string;
  setAssessmentUrl: (url: string) => void;

  // 専門支援マスタ（カリキュラム／タブレット どちらの生徒にも割り当てられる）
  supportPrograms: SupportProgram[];
  getSupportProgramById: (id: string) => SupportProgram | undefined;
  addSupportProgram: (input: Omit<SupportProgram, "id">) => void;
  updateSupportProgram: (
    id: string,
    patch: Partial<Omit<SupportProgram, "id">>
  ) => void;
  deleteSupportProgram: (id: string) => void;

  // 専門支援の割り当て（その日に実施する専門支援）
  getAssignedSupportIds: (studentId: string, date: Date) => string[];
  addSupportAssignment: (
    studentId: string,
    date: Date,
    programId: string
  ) => void;
  removeSupportAssignment: (
    studentId: string,
    date: Date,
    programId: string
  ) => void;

  // 支援進行ボードの記録担当（職員名。未設定なら ""）
  getRecorder: (studentId: string, date: Date) => string;
  setRecorder: (studentId: string, date: Date, staffName: string) => void;
  /** 記録をしない職員の名前（日付に関係なく続く設定） */
  nonRecorders: string[];
  setStaffRecords: (staffName: string, records: boolean) => void;
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function useAttendanceStore(): AttendanceStore {
  const [hydrated, setHydrated] = useState(false);
  const [typeById, setTypeById] = useState<Record<string, StudentType>>({});
  const [overrides, setOverrides] = useState<Record<string, Material>>({});
  const [presentByDate, setPresentByDate] = useState<Record<string, string[]>>({});
  const [absentByDate, setAbsentByDate] = useState<Record<string, string[]>>({});
  // 送迎アプリ側でお休みになった児童（送迎アプリからのみ書き込まれる）
  const [transportAbsences, setTransportAbsences] = useState<Record<string, string[]>>({});
  // 送迎アプリ側で「来る」になっている児童（月の予定に無い追加利用もここに入る）
  const [transportAdditions, setTransportAdditions] = useState<Record<string, string[]>>({});
  // この画面で「休み」「出席を追加」にした児童（送迎アプリの同期では消えない。送迎アプリの内容より優先）
  const [supportAbsences, setSupportAbsences] = useState<Record<string, string[]>>({});
  const [supportAdditions, setSupportAdditions] = useState<Record<string, string[]>>({});
  // 生徒ごとのSSTの有無・プリント枚数。「生徒設定」で決める（2026/11/27 までは送迎アプリから届いていた）。
  // 画面の共有データ（json 欄）とは別の studentStudy 欄に置く。保存は setStudy だけが、この欄だけを書き換える
  const [studentStudy, setStudentStudy] = useState<Record<string, StudentStudy>>({});
  const lastStudyRef = useRef<string>("");
  const [materials, setMaterials] = useState<TeachingMaterial[]>(
    DEFAULT_TEACHING_MATERIALS
  );
  const [assignments, setAssignments] = useState<Record<string, string[]>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [assessmentUrl, setAssessmentUrlState] = useState<string>("");
  const [supportPrograms, setSupportPrograms] = useState<SupportProgram[]>([]);
  const [supportAssignments, setSupportAssignments] = useState<
    Record<string, string[]>
  >({});

  // 支援進行ボードの記録担当。recordId -> 職員名
  const [floorRecorders, setFloorRecorders] = useState<Record<string, string>>({});

  const [nonRecorders, setNonRecorders] = useState<string[]>([]);
  const [hiddenStudents, setHiddenStudents] = useState<string[]>([]);

  const clientIdRef = useRef<string>("");
  if (!clientIdRef.current) clientIdRef.current = makeClientId();
  const lastSyncedRef = useRef<string>("");
  // クラウドの内容を実際に受け取れたか。受け取れていれば「全部消した」も
  // 利用者の意思として保存してよい（受け取れていないうちは消さない）。
  const loadedFromCloudRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 保存していない変更がある間（保存待ち〜保存中）は true。
  // この間にクラウドから古い内容の通知が届いても、押したばかりの変更を上書きしないようにする
  const dirtyRef = useRef(false);
  const saveSeqRef = useRef(0);
  const [localBackupAvailable, setLocalBackupAvailable] = useState(false);

  const applyData = useCallback((d: Partial<PersistedState>) => {
    setTypeById(d.typeById ?? {});
    setOverrides(d.overrides ?? {});
    setPresentByDate(d.presentByDate ?? {});
    setAbsentByDate(d.absentByDate ?? {});
    setTransportAbsences(d.transportAbsences ?? {});
    setTransportAdditions(d.transportAdditions ?? {});
    setSupportAbsences(d.supportAbsences ?? {});
    setSupportAdditions(d.supportAdditions ?? {});
    if (d.materials) setMaterials(d.materials);
    setAssignments(d.assignments ?? {});
    setNotes(d.notes ?? {});
    setAssessmentUrlState(d.assessmentUrl ?? "");
    setSupportPrograms(d.supportPrograms ?? []);
    setSupportAssignments(d.supportAssignments ?? {});
    setFloorRecorders(d.floorRecorders ?? {});
    setNonRecorders(d.floorNonRecorders ?? []);
    setHiddenStudents(d.hiddenStudents ?? []);
  }, []);

  // Firestore からリアルタイム購読（他PCの変更も自動反映）
  useEffect(() => {
    const ref = doc(db, "workspace", getWorkspaceId());
    const unsub = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        const json = snap.exists()
          ? (snap.data().json as string | undefined)
          : undefined;
        // SST・枚数は別の欄。保存待ちかどうかに関係なく、届いたらすぐ出す。
        // （まだ別の欄に移っていないときは、以前の json 欄の中の分を使う）
        const studyRaw = snap.exists() ? snap.data().studentStudy : undefined;
        let studyStr = typeof studyRaw === "string" ? studyRaw : "";
        if (!studyStr && json) {
          try {
            studyStr = JSON.stringify((JSON.parse(json) as Partial<PersistedState>).studentStudy ?? {});
          } catch {
            /* 壊れたデータは無視 */
          }
        }
        if (studyStr && studyStr !== lastStudyRef.current) {
          try {
            setStudentStudy(JSON.parse(studyStr) as Record<string, StudentStudy>);
            lastStudyRef.current = studyStr;
          } catch {
            /* 壊れたデータは無視 */
          }
        }
        if (json && json !== lastSyncedRef.current && !dirtyRef.current) {
          lastSyncedRef.current = json;
          try {
            applyData(JSON.parse(json) as Partial<PersistedState>);
          } catch {
            /* 壊れたデータは無視 */
          }
        }
        // サーバー確定応答（キャッシュではない）を受け取ってから保存を許可する。
        // → クラウドの最新を読み込む前に、空データで上書きしてしまう事故を防ぐ。
        if (!snap.metadata.fromCache) {
          loadedFromCloudRef.current = true;
          setHydrated(true);
        }
      },
      () => setHydrated(true)
    );
    return () => unsub();
  }, [applyData]);

  // 端末に旧ローカルデータがあるか（クラウド移行の案内用）
  useEffect(() => {
    try {
      if (window.localStorage.getItem(MIGRATED_FLAG_KEY)) return;
      const raw = window.localStorage.getItem(LOCAL_BACKUP_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<PersistedState>;
        const hasSomething =
          (d.presentByDate && Object.keys(d.presentByDate).length > 0) ||
          (d.materials && d.materials.length > 0) ||
          (d.notes && Object.keys(d.notes).length > 0);
        setLocalBackupAvailable(Boolean(hasSomething));
      }
    } catch {
      /* 無視 */
    }
  }, []);

  const currentData = useMemo<PersistedState>(
    () => ({
      typeById,
      overrides,
      presentByDate,
      absentByDate,
      materials,
      assignments,
      notes,
      assessmentUrl,
      supportPrograms,
      supportAssignments,
      transportAbsences,
      transportAdditions,
      supportAbsences,
      supportAdditions,
      floorRecorders,
      floorNonRecorders: nonRecorders,
      hiddenStudents,
    }),
    [
      typeById,
      overrides,
      presentByDate,
      absentByDate,
      materials,
      assignments,
      notes,
      assessmentUrl,
      supportPrograms,
      supportAssignments,
      transportAbsences,
      transportAdditions,
      supportAbsences,
      supportAdditions,
      floorRecorders,
      nonRecorders,
      hiddenStudents,
    ]
  );

  // 変更を Firestore に保存（デバウンス。自分の書き込みは再取込しない）
  useEffect(() => {
    if (!hydrated) return;
    const serialized = JSON.stringify(currentData);
    if (serialized === lastSyncedRef.current) {
      dirtyRef.current = false; // 変更が元に戻った＝未保存は無い
      return;
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    dirtyRef.current = true;
    const seq = ++saveSeqRef.current;
    saveTimerRef.current = setTimeout(() => {
      const localData = currentData;
      const ref = doc(db, "workspace", getWorkspaceId());
      // トランザクションで「今のクラウドの最新」を読んでから安全にマージして書く。
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        let cloud: Partial<PersistedState> = {};
        if (snap.exists()) {
          const j = snap.data().json;
          if (typeof j === "string") {
            try {
              cloud = JSON.parse(j) as Partial<PersistedState>;
            } catch {
              /* 壊れたクラウドデータは無視 */
            }
          }
        }
        const merged = mergePreferNonEmpty(
          cloud,
          localData,
          loadedFromCloudRef.current
        );
        const mergedJson = JSON.stringify(merged);
        tx.set(
          ref,
          {
            json: mergedJson,
            updatedAt: serverTimestamp(),
            updatedBy: clientIdRef.current,
          },
          { merge: true }
        );
        return { merged, mergedJson };
      })
        .then(({ merged, mergedJson }) => {
          // 保存中にさらに変更していたら、そちらの保存が終わるまで「未保存」のまま
          if (seq !== saveSeqRef.current) return;
          lastSyncedRef.current = mergedJson;
          dirtyRef.current = false;
          // クラウド側にしか無かったデータが補完された場合は、ローカルにも反映
          if (mergedJson !== serialized) applyData(merged);
        })
        .catch(() => {
          /* 保存失敗（オフライン等）は次の変更時に再送される */
          if (seq === saveSeqRef.current) dirtyRef.current = false;
        });
    }, 700);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [hydrated, currentData, applyData]);

  // 上書き：この端末のデータでクラウドを置き換える
  const migrateFromLocalStorage = useCallback((): boolean => {
    try {
      const raw = window.localStorage.getItem(LOCAL_BACKUP_KEY);
      if (!raw) return false;
      applyData(JSON.parse(raw) as Partial<PersistedState>);
      window.localStorage.setItem(MIGRATED_FLAG_KEY, "1");
      setLocalBackupAvailable(false);
      return true;
    } catch {
      return false;
    }
  }, [applyData]);

  // 統合：この端末のデータを、今のクラウドデータに足し合わせる（何も消さない）
  const mergeFromLocalStorage = useCallback((): boolean => {
    try {
      const raw = window.localStorage.getItem(LOCAL_BACKUP_KEY);
      if (!raw) return false;
      const local = JSON.parse(raw) as Partial<PersistedState>;

      // 教材：id でユニオン（重複は既存を優先）
      setMaterials((cur) => {
        const map = new Map(cur.map((m) => [m.id, m]));
        for (const m of local.materials ?? []) if (!map.has(m.id)) map.set(m.id, m);
        return [...map.values()];
      });
      // 出席・欠席：日付ごとにユニオン
      setPresentByDate((cur) => mergeDateLists(cur, local.presentByDate ?? {}));
      setAbsentByDate((cur) => mergeDateLists(cur, local.absentByDate ?? {}));
      // 教材割り当て：recordId ごとにユニオン（最大3）
      setAssignments((cur) => {
        const next = { ...cur };
        for (const [rec, ids] of Object.entries(local.assignments ?? {})) {
          const merged = [...(next[rec] ?? [])];
          for (const id of ids) {
            if (!merged.includes(id) && merged.length < MAX_PRINT_COUNT) {
              merged.push(id);
            }
          }
          next[rec] = merged;
        }
        return next;
      });
      // 提供形態・手動教材：競合は既存（クラウド）を優先、無い分だけ追加
      setTypeById((cur) => ({ ...(local.typeById ?? {}), ...cur }));
      setOverrides((cur) => ({ ...(local.overrides ?? {}), ...cur }));
      // 支援メモ：競合は両方を改行で連結（消さない）
      setNotes((cur) => {
        const next = { ...cur };
        for (const [sid, text] of Object.entries(local.notes ?? {})) {
          if (!next[sid]) next[sid] = text;
          else if (next[sid] !== text) next[sid] = `${next[sid]}\n${text}`;
        }
        return next;
      });

      window.localStorage.setItem(MIGRATED_FLAG_KEY, "1");
      setLocalBackupAvailable(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  const hiddenSet = useMemo(() => new Set(hiddenStudents), [hiddenStudents]);

  const students = useMemo<Student[]>(() => {
    const names = new Set<string>();
    for (const list of Object.values(presentByDate)) list.forEach((n) => names.add(n));
    for (const list of Object.values(absentByDate)) list.forEach((n) => names.add(n));
    // 送迎アプリから来た子も名簿に入れる（月の予定に無い追加利用の初日でも出せるように）
    for (const list of Object.values(transportAdditions)) list.forEach((n) => names.add(n));
    for (const list of Object.values(supportAdditions)) list.forEach((n) => names.add(n));
    Object.keys(typeById).forEach((n) => names.add(n));

    return [...names]
      .filter((n) => !hiddenSet.has(n))
      .sort((a, b) => a.localeCompare(b, "ja"))
      .map((name) => ({
        id: name,
        name,
        type: typeById[name] ?? DEFAULT_STUDENT_TYPE,
        color: colorForName(name),
      }));
  }, [presentByDate, absentByDate, transportAdditions, supportAdditions, typeById, hiddenSet]);

  // 出席は「月のカレンダー取込 ＋ 送迎アプリの来る子 − 送迎アプリの休みの子」に、
  // この画面での操作（休み／出席を追加）を重ねたもの。この画面での操作が最優先
  const records = useMemo<AttendanceRecord[]>(() => {
    const dates = new Set([
      ...Object.keys(presentByDate),
      ...Object.keys(transportAdditions),
      ...Object.keys(supportAdditions),
    ]);
    const recs: AttendanceRecord[] = [];
    for (const dateKey of dates) {
      const added = new Set(supportAdditions[dateKey] ?? []);
      const off = new Set([
        ...(transportAbsences[dateKey] ?? []).filter((n) => !added.has(n)),
        ...(supportAbsences[dateKey] ?? []),
      ]);
      const ids = new Set([
        ...(presentByDate[dateKey] ?? []),
        ...(transportAdditions[dateKey] ?? []),
        ...added,
      ]);
      for (const id of ids) {
        if (off.has(id) || hiddenSet.has(id)) continue;
        recs.push({ id: makeRecordId(id, dateKey), studentId: id, date: dateKey });
      }
    }
    return recs;
  }, [presentByDate, transportAdditions, transportAbsences, supportAdditions, supportAbsences, hiddenSet]);

  const resolved = useMemo(
    () => resolveAttendance(students, records, overrides),
    [students, records, overrides]
  );

  const studentOrder = useMemo(
    () => new Map(students.map((s, i) => [s.id, i])),
    [students]
  );

  const getForDate = useCallback(
    (date: Date): ResolvedAttendance[] => {
      const key = toDateKey(date);
      const list: ResolvedAttendance[] = [];
      for (const item of resolved.values()) {
        if (item.record.date === key) list.push(item);
      }
      list.sort(
        (a, b) =>
          (studentOrder.get(a.student.id) ?? 0) -
          (studentOrder.get(b.student.id) ?? 0)
      );
      return list;
    },
    [resolved, studentOrder]
  );

  const getAbsentNamesOnDate = useCallback(
    (date: Date): string[] => {
      const key = toDateKey(date);
      const present = new Set(records.filter((r) => r.date === key).map((r) => r.studentId));
      const all = new Set([
        ...(absentByDate[key] ?? []),
        ...(transportAbsences[key] ?? []),
        ...(supportAbsences[key] ?? []),
      ]);
      return [...all].filter((n) => !present.has(n) && !hiddenSet.has(n)).sort((a, b) => a.localeCompare(b, "ja"));
    },
    [records, absentByDate, transportAbsences, supportAbsences, hiddenSet]
  );

  const countPendingOnDate = useCallback(
    (date: Date): number =>
      getForDate(date).filter((r) => r.requiresSelection).length,
    [getForDate]
  );

  const getUnattendedStudents = useCallback(
    (date: Date): Student[] => {
      const key = toDateKey(date);
      const present = new Set(records.filter((r) => r.date === key).map((r) => r.studentId));
      return students.filter((s) => !present.has(s.id));
    },
    [records, students]
  );

  const setStudentType = useCallback((studentId: string, type: StudentType) => {
    setTypeById((prev) => ({ ...prev, [studentId]: type }));
  }, []);

  const deleteStudent = useCallback((studentId: string) => {
    setHiddenStudents((prev) => (prev.includes(studentId) ? prev : [...prev, studentId]));
  }, []);
  const restoreStudent = useCallback((studentId: string) => {
    setHiddenStudents((prev) => prev.filter((n) => n !== studentId));
  }, []);

  // SST・枚数の保存。json 欄の保存（まとめて書き直す仕組み）には乗せず、studentStudy 欄の
  // その生徒の分だけを、最新を読んでから書き換える（他の端末の変更を消さないため）。
  // 保存できたら、送迎アプリ（カレンダーの表示に使う）にも知らせる。そちらの失敗では止めない
  const setStudy = useCallback(async (studentId: string, study: StudentStudy): Promise<string | null> => {
    const next: StudentStudy = {
      hasSST: study.hasSST,
      printCount: Math.max(1, Math.min(MAX_PRINT_COUNT, Math.round(study.printCount) || 3)),
    };
    const before = studentStudy;
    setStudentStudy((prev) => ({ ...prev, [studentId]: next }));
    try {
      const ref = doc(db, "workspace", getWorkspaceId());
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const raw = snap.exists() ? snap.data().studentStudy : undefined;
        let saved: Record<string, StudentStudy> = {};
        if (typeof raw === "string" && raw) saved = JSON.parse(raw) as Record<string, StudentStudy>;
        tx.set(ref, { studentStudy: JSON.stringify({ ...saved, [studentId]: next }) }, { merge: true });
      });
    } catch {
      setStudentStudy(before);
      return "保存できませんでした。通信環境を確かめて、もう一度選んでください。";
    }
    fetch("/api/study-settings/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names: [studentId], workspace: getWorkspaceId() }),
    }).catch(() => {
      /* 送迎アプリへの連絡が失敗しても、ここでの保存は済んでいる */
    });
    return null;
  }, [studentStudy]);

  const setMaterial = useCallback(
    (studentId: string, date: Date, material: Material) => {
      const id = makeRecordId(studentId, toDateKey(date));
      setOverrides((prev) => ({ ...prev, [id]: material }));
    },
    []
  );

  const clearMaterial = useCallback((studentId: string, date: Date) => {
    const id = makeRecordId(studentId, toDateKey(date));
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const addAttendance = useCallback((studentId: string, date: Date) => {
    const key = toDateKey(date);
    setSupportAdditions((prev) => {
      const list = prev[key] ?? [];
      if (list.includes(studentId)) return prev;
      return { ...prev, [key]: [...list, studentId] };
    });
    setSupportAbsences((prev) => {
      const list = prev[key];
      if (!list || !list.includes(studentId)) return prev;
      const nextList = list.filter((id) => id !== studentId);
      const next = { ...prev };
      if (nextList.length > 0) next[key] = nextList;
      else delete next[key];
      return next;
    });
  }, []);

  const removeAttendance = useCallback((studentId: string, date: Date) => {
    const key = toDateKey(date);
    const recId = makeRecordId(studentId, key);
    setSupportAbsences((prev) => {
      const list = prev[key] ?? [];
      if (list.includes(studentId)) return prev;
      return { ...prev, [key]: [...list, studentId] };
    });
    setSupportAdditions((prev) => {
      const list = prev[key];
      if (!list || !list.includes(studentId)) return prev;
      const nextList = list.filter((id) => id !== studentId);
      const next = { ...prev };
      if (nextList.length > 0) next[key] = nextList;
      else delete next[key];
      return next;
    });
    setOverrides((prev) => {
      if (!(recId in prev)) return prev;
      const next = { ...prev };
      delete next[recId];
      return next;
    });
    // 割り当て教材も掃除
    setAssignments((prev) => {
      if (!(recId in prev)) return prev;
      const next = { ...prev };
      delete next[recId];
      return next;
    });
  }, []);

  const importMonth = useCallback((parsed: ParsedMonth): ImportResult => {
    const prefix = monthKey(parsed.year, parsed.month);
    setPresentByDate((prev) => {
      const next: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(prev)) if (!k.startsWith(prefix)) next[k] = v;
      for (const [k, v] of Object.entries(parsed.presentByDate)) next[k] = v;
      return next;
    });
    setAbsentByDate((prev) => {
      const next: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(prev)) if (!k.startsWith(prefix)) next[k] = v;
      for (const [k, v] of Object.entries(parsed.absentByDate)) next[k] = v;
      return next;
    });
    const present = Object.values(parsed.presentByDate).reduce(
      (sum, list) => sum + list.length,
      0
    );
    return {
      days: Object.keys(parsed.presentByDate).length,
      present,
      students: parsed.studentNames.length,
    };
  }, []);

  const clearMonth = useCallback((year: number, month: number) => {
    const prefix = monthKey(year, month);
    const strip = (obj: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(obj).filter(([k]) => !k.startsWith(prefix)));
    setPresentByDate((prev) => strip(prev));
    setAbsentByDate((prev) => strip(prev));
  }, []);

  const clearAll = useCallback(() => {
    setPresentByDate({});
    setAbsentByDate({});
    setSupportAbsences({});
    setSupportAdditions({});
    setOverrides({});
    setAssignments({});
  }, []);

  // ---- 教材マスタ ----
  const materialMap = useMemo(
    () => new Map(materials.map((m) => [m.id, m])),
    [materials]
  );
  const getMaterialById = useCallback(
    (id: string) => materialMap.get(id),
    [materialMap]
  );
  const addMaterial = useCallback((input: Omit<TeachingMaterial, "id">) => {
    setMaterials((prev) => [...prev, { ...input, id: newMaterialId() }]);
  }, []);
  const updateMaterial = useCallback(
    (id: string, patch: Partial<Omit<TeachingMaterial, "id">>) => {
      setMaterials((prev) =>
        prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
      );
    },
    []
  );
  const deleteMaterial = useCallback((id: string) => {
    setMaterials((prev) => prev.filter((m) => m.id !== id));
    // 割り当てからも取り除く
    setAssignments((prev) => {
      const next: Record<string, string[]> = {};
      for (const [k, ids] of Object.entries(prev)) {
        const filtered = ids.filter((mid) => mid !== id);
        if (filtered.length > 0) next[k] = filtered;
      }
      return next;
    });
  }, []);

  const importMaterials = useCallback(
    (incoming: TeachingMaterial[]): number => {
      const sig = new Set(materials.map((m) => `${m.title}|${m.url}`));
      const ids = new Set(materials.map((m) => m.id));
      const toAdd: TeachingMaterial[] = [];
      for (const m of incoming) {
        if (!m || !m.title) continue;
        const url = String(m.url ?? "");
        const key = `${m.title}|${url}`;
        if (sig.has(key)) continue; // 同じ内容は重複させない
        sig.add(key);
        const id = m.id && !ids.has(m.id) ? String(m.id) : newMaterialId();
        ids.add(id);
        const type =
          m.type === "free" || m.type === "sst" || m.type === "other"
            ? m.type
            : "other";
        toAdd.push({ id, title: String(m.title), url, type });
      }
      if (toAdd.length) setMaterials((cur) => [...cur, ...toAdd]);
      return toAdd.length;
    },
    [materials]
  );

  // ---- 割り当て ----
  const getAssignedMaterialIds = useCallback(
    (studentId: string, date: Date): string[] =>
      assignments[makeRecordId(studentId, toDateKey(date))] ?? [],
    [assignments]
  );
  const addAssignment = useCallback(
    (studentId: string, date: Date, materialId: string) => {
      const recId = makeRecordId(studentId, toDateKey(date));
      setAssignments((prev) => {
        const list = prev[recId] ?? [];
        if (list.includes(materialId) || list.length >= studyOf(studentStudy, studentId).printCount)
          return prev;
        return { ...prev, [recId]: [...list, materialId] };
      });
    },
    [studentStudy]
  );
  const removeAssignment = useCallback(
    (studentId: string, date: Date, materialId: string) => {
      const recId = makeRecordId(studentId, toDateKey(date));
      setAssignments((prev) => {
        const list = prev[recId];
        if (!list) return prev;
        const filtered = list.filter((mid) => mid !== materialId);
        const next = { ...prev };
        if (filtered.length > 0) next[recId] = filtered;
        else delete next[recId];
        return next;
      });
    },
    []
  );

  // ---- 支援メモ ----
  const getNote = useCallback(
    (studentId: string): string => notes[studentId] ?? "",
    [notes]
  );
  const setNote = useCallback((studentId: string, text: string) => {
    setNotes((prev) => {
      const next = { ...prev };
      if (text.trim()) next[studentId] = text;
      else delete next[studentId];
      return next;
    });
  }, []);

  // ---- 専門支援マスタ ----
  const supportProgramMap = useMemo(
    () => new Map(supportPrograms.map((p) => [p.id, p])),
    [supportPrograms]
  );
  const getSupportProgramById = useCallback(
    (id: string) => supportProgramMap.get(id),
    [supportProgramMap]
  );
  const addSupportProgram = useCallback(
    (input: Omit<SupportProgram, "id">) => {
      setSupportPrograms((prev) => [
        ...prev,
        { ...input, id: newSupportProgramId() },
      ]);
    },
    []
  );
  const updateSupportProgram = useCallback(
    (id: string, patch: Partial<Omit<SupportProgram, "id">>) => {
      setSupportPrograms((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
      );
    },
    []
  );
  const deleteSupportProgram = useCallback((id: string) => {
    setSupportPrograms((prev) => prev.filter((p) => p.id !== id));
    // 割り当てからも取り除く
    setSupportAssignments((prev) => {
      const next: Record<string, string[]> = {};
      for (const [k, ids] of Object.entries(prev)) {
        const filtered = ids.filter((pid) => pid !== id);
        if (filtered.length > 0) next[k] = filtered;
      }
      return next;
    });
  }, []);

  // ---- 専門支援の割り当て ----
  const getAssignedSupportIds = useCallback(
    (studentId: string, date: Date): string[] =>
      supportAssignments[makeRecordId(studentId, toDateKey(date))] ?? [],
    [supportAssignments]
  );
  const addSupportAssignment = useCallback(
    (studentId: string, date: Date, programId: string) => {
      const recId = makeRecordId(studentId, toDateKey(date));
      setSupportAssignments((prev) => {
        const list = prev[recId] ?? [];
        if (list.includes(programId)) return prev;
        return { ...prev, [recId]: [...list, programId] };
      });
    },
    []
  );
  const removeSupportAssignment = useCallback(
    (studentId: string, date: Date, programId: string) => {
      const recId = makeRecordId(studentId, toDateKey(date));
      setSupportAssignments((prev) => {
        const list = prev[recId];
        if (!list) return prev;
        const filtered = list.filter((pid) => pid !== programId);
        const next = { ...prev };
        if (filtered.length > 0) next[recId] = filtered;
        else delete next[recId];
        return next;
      });
    },
    []
  );

  // ---- カリキュラムアセスメントシートのURL ----
  const getRecorder = useCallback(
    (studentId: string, date: Date) =>
      floorRecorders[makeRecordId(studentId, toDateKey(date))] ?? "",
    [floorRecorders]
  );

  const setRecorder = useCallback(
    (studentId: string, date: Date, staffName: string) => {
      const id = makeRecordId(studentId, toDateKey(date));
      setFloorRecorders((prev) => {
        const next = { ...prev };
        if (staffName) next[id] = staffName;
        else delete next[id];
        return next;
      });
    },
    []
  );

  const setStaffRecords = useCallback((staffName: string, records: boolean) => {
    setNonRecorders((prev) => {
      const rest = prev.filter((n) => n !== staffName);
      return records ? rest : [...rest, staffName];
    });
  }, []);

  // 登録が無い教室は、教室ごとの初期URLを使う。端末の記録（教室）は読み込み後にしか
  // 使えないので、読み込み前は出さない（画面の食い違いを防ぐ）
  const effectiveAssessmentUrl =
    assessmentUrl || (hydrated ? DEFAULT_ASSESSMENT_URLS[getWorkspaceId()] ?? "" : "");

  const setAssessmentUrl = useCallback((url: string) => {
    setAssessmentUrlState(url.trim());
  }, []);

  const importedMonths = useMemo(() => {
    const set = new Set<string>();
    Object.keys(presentByDate).forEach((k) => set.add(k.slice(0, 7)));
    return [...set].sort();
  }, [presentByDate]);

  return {
    hydrated,
    hasData: Object.keys(presentByDate).length > 0,
    students,
    importedMonths,
    localBackupAvailable,
    migrateFromLocalStorage,
    mergeFromLocalStorage,
    getForDate,
    getAbsentNamesOnDate,
    countPendingOnDate,
    getUnattendedStudents,
    setStudentType,
    deleteStudent,
    hiddenStudents,
    restoreStudent,
    getStudy: (studentId: string) => studyOf(studentStudy, studentId),
    hasStudySetting: (studentId: string) => studentId in studentStudy,
    setStudy,
    setMaterial,
    clearMaterial,
    addAttendance,
    removeAttendance,
    importMonth,
    clearMonth,
    clearAll,
    materials,
    getMaterialById,
    addMaterial,
    updateMaterial,
    deleteMaterial,
    importMaterials,
    getAssignedMaterialIds,
    addAssignment,
    removeAssignment,
    getNote,
    setNote,
    assessmentUrl: effectiveAssessmentUrl,
    setAssessmentUrl,
    supportPrograms,
    getSupportProgramById,
    addSupportProgram,
    updateSupportProgram,
    deleteSupportProgram,
    getAssignedSupportIds,
    addSupportAssignment,
    removeSupportAssignment,
    getRecorder,
    setRecorder,
    nonRecorders,
    setStaffRecords,
  };
}
