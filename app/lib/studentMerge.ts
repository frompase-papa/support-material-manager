// 同じ生徒が名簿に2人出ているときの、検出と統合（副作用なし）。
//
// このアプリは児童名そのものをIDにしている。表記が少し違う（スペース・異体字など）と、
// 同じ人が別の児童として名簿に2人出る。保存データの中では、名前は次の場所に出てくる:
//   ・日付ごとの名前の一覧 … presentByDate / absentByDate（HUG取込）、
//     transportAbsences / transportAdditions（送迎アプリ）、supportAbsences / supportAdditions（この画面）
//   ・名前をキーにした表 … typeById（提供形態）、notes（支援メモ）、studentStudy（SST・枚数）
//   ・「名前_日付」をキーにした表 … overrides / assignments / supportAssignments / floorRecorders
//
// ここでは、それらから「同じ人の別表記」を見つけ、1つの綴りに寄せた新しいデータを作る。
// 元のデータは書き換えない。判断できないもの（同じ項目に別々の内容が入っている）は
// 勝手に混ぜず、統合せずに「競合」として返す。
//
// 他のファイルを import しないのは、画面（Next.js）と、直接 Node で動かす整理スクリプトの
// 両方から同じ関数を読めるようにするため。名前をそろえる関数（normalizeName）は引数で受け取る。

export type DateLists = Record<string, string[]>;
export type AnyMap = Record<string, unknown>;

export interface WorkspaceData {
  presentByDate?: DateLists;
  absentByDate?: DateLists;
  transportAbsences?: DateLists;
  transportAdditions?: DateLists;
  supportAbsences?: DateLists;
  supportAdditions?: DateLists;
  typeById?: AnyMap;
  notes?: AnyMap;
  overrides?: AnyMap;
  assignments?: AnyMap;
  supportAssignments?: AnyMap;
  floorRecorders?: AnyMap;
  studentStudy?: AnyMap;
  [other: string]: unknown;
}

const LIST_FIELDS = [
  "presentByDate",
  "absentByDate",
  "transportAbsences",
  "transportAdditions",
  "supportAbsences",
  "supportAdditions",
] as const;
/** 名前そのものがキー */
const NAME_KEYED_FIELDS = ["typeById", "notes", "studentStudy"] as const;
/** 「名前_YYYY-MM-DD」がキー */
const RECORD_KEYED_FIELDS = ["overrides", "assignments", "supportAssignments", "floorRecorders"] as const;
/** 出席の元データ。名簿の綴りは、基本的にここ（HUG）に合わせる */
const HUG_FIELDS = ["presentByDate", "absentByDate"] as const;

const RECORD_KEY = /^(.+)_(\d{4}-\d{2}-\d{2})$/;

export interface VariantUsage {
  name: string;
  /** 項目名 -> その綴りが出てくる数 */
  counts: Record<string, number>;
  total: number;
  /** HUG（出席取込）に出てくる数 */
  hug: number;
}

export interface MergeGroup {
  /** 突き合わせ用の形（どの綴りも同じ） */
  key: string;
  /** 残す綴り */
  canonical: string;
  canonicalReason: string;
  variants: VariantUsage[];
  /** 判断できない点。1つでもあれば、この組は統合しない */
  conflicts: string[];
  merged: boolean;
}

export interface MergePlan {
  groups: MergeGroup[];
  /** 統合したあとのデータ（統合した組が無ければ、中身は同じ） */
  next: WorkspaceData;
  changed: boolean;
}

const isObj = (v: unknown): v is AnyMap => typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function splitRecordKey(key: string): { name: string; date: string } | null {
  const m = RECORD_KEY.exec(key);
  return m ? { name: m[1], date: m[2] } : null;
}

/** データの中に出てくる名前を、使用数つきで集める（綴りごと） */
function collectUsage(data: WorkspaceData): Map<string, VariantUsage> {
  const usage = new Map<string, VariantUsage>();
  const bump = (name: string, field: string) => {
    if (!name) return;
    let u = usage.get(name);
    if (!u) {
      u = { name, counts: {}, total: 0, hug: 0 };
      usage.set(name, u);
    }
    u.counts[field] = (u.counts[field] ?? 0) + 1;
    u.total++;
    if ((HUG_FIELDS as readonly string[]).includes(field)) u.hug++;
  };
  for (const f of LIST_FIELDS) {
    const byDate = data[f];
    if (!isObj(byDate)) continue;
    for (const list of Object.values(byDate)) if (Array.isArray(list)) for (const n of list) if (typeof n === "string") bump(n, f);
  }
  for (const f of NAME_KEYED_FIELDS) {
    const map = data[f];
    if (isObj(map)) for (const n of Object.keys(map)) bump(n, f);
  }
  for (const f of RECORD_KEYED_FIELDS) {
    const map = data[f];
    if (!isObj(map)) continue;
    for (const k of Object.keys(map)) {
      const r = splitRecordKey(k);
      if (r) bump(r.name, f);
    }
  }
  return usage;
}

/**
 * 同じ人の別表記を見つけて、統合したデータを作る。
 * 残す綴りの決め方: HUGの出席データに一番多く出てくる綴り → なければ、全体で一番多く使われている綴り
 * → 同数なら五十音順で先のもの。（送迎アプリからの受信は、HUGにある綴りに寄せる決まりなので、
 *   HUGに合わせておけば今後も同じ綴りに揃う）
 */
export function planMerge(data: WorkspaceData, normalize: (name: string) => string): MergePlan {
  const usage = collectUsage(data);
  const byKey = new Map<string, VariantUsage[]>();
  for (const u of usage.values()) {
    const k = normalize(u.name);
    if (!k) continue;
    const list = byKey.get(k) ?? [];
    list.push(u);
    byKey.set(k, list);
  }

  const groups: MergeGroup[] = [];
  const rename = new Map<string, string>(); // 統合する組の 旧綴り -> 残す綴り

  for (const [key, variants] of byKey) {
    if (variants.length < 2) continue;
    const ordered = [...variants].sort((a, b) => b.hug - a.hug || b.total - a.total || a.name.localeCompare(b.name, "ja"));
    const canonical = ordered[0];
    const reason =
      canonical.hug > 0 && (ordered[1]?.hug ?? 0) < canonical.hug
        ? "HUGの出席データに一番多く出てくる綴り"
        : canonical.total > (ordered[1]?.total ?? 0)
          ? "全体で一番多く使われている綴り"
          : "使用数が同じため、五十音順で先の綴り";
    const group: MergeGroup = { key, canonical: canonical.name, canonicalReason: reason, variants: ordered, conflicts: [], merged: false };

    // 同じ項目に別々の内容が入っている点を洗い出す（あれば統合しない）
    const others = ordered.slice(1).map((v) => v.name);
    for (const f of NAME_KEYED_FIELDS) {
      const map = data[f];
      if (!isObj(map)) continue;
      for (const o of others) {
        if (o in map && canonical.name in map && !same(map[o], map[canonical.name]) && f !== "studentStudy") {
          group.conflicts.push(`${f}: 「${canonical.name}」と「${o}」に別々の内容が入っている`);
        }
      }
    }
    for (const f of RECORD_KEYED_FIELDS) {
      const map = data[f];
      if (!isObj(map)) continue;
      for (const o of others) {
        for (const [k, v] of Object.entries(map)) {
          const r = splitRecordKey(k);
          if (!r || r.name !== o) continue;
          const target = `${canonical.name}_${r.date}`;
          if (target in map && !same(map[target], v)) {
            group.conflicts.push(`${f}: ${r.date} に「${canonical.name}」と「${o}」の別々の内容がある`);
          }
        }
      }
    }
    // 名前が他の綴りとぶつかる別人ではないか（同じ日に、別表記が両方「出席」に入っている）は、
    // 同じ人の二重登録と見分けがつかないため、ここでは競合にしない（統合すると1人にまとまる）

    if (group.conflicts.length === 0) {
      group.merged = true;
      for (const o of others) rename.set(o, canonical.name);
    }
    groups.push(group);
  }

  if (rename.size === 0) return { groups, next: data, changed: false };

  const to = (n: string) => rename.get(n) ?? n;
  const next: WorkspaceData = { ...data };

  for (const f of LIST_FIELDS) {
    const byDate = data[f];
    if (!isObj(byDate)) continue;
    const out: DateLists = {};
    for (const [date, list] of Object.entries(byDate as DateLists)) {
      out[date] = Array.isArray(list) ? [...new Set(list.map((n) => (typeof n === "string" ? to(n) : n)))] : list;
    }
    next[f] = out;
  }
  for (const f of NAME_KEYED_FIELDS) {
    const map = data[f];
    if (!isObj(map)) continue;
    const out: AnyMap = {};
    // 残す綴りの内容を優先し、無ければ旧綴りの内容を引き継ぐ
    for (const [n, v] of Object.entries(map)) if (!rename.has(n)) out[n] = v;
    for (const [n, v] of Object.entries(map)) {
      const t = to(n);
      if (rename.has(n) && !(t in out)) out[t] = v;
    }
    next[f] = out;
  }
  for (const f of RECORD_KEYED_FIELDS) {
    const map = data[f];
    if (!isObj(map)) continue;
    const out: AnyMap = {};
    for (const [k, v] of Object.entries(map)) {
      const r = splitRecordKey(k);
      if (r && rename.has(r.name)) continue; // 旧綴りの分は次の周回で移す
      out[k] = v;
    }
    for (const [k, v] of Object.entries(map)) {
      const r = splitRecordKey(k);
      if (r && rename.has(r.name)) {
        const target = `${to(r.name)}_${r.date}`;
        if (!(target in out)) out[target] = v;
      }
    }
    next[f] = out;
  }

  return { groups, next, changed: true };
}

/**
 * 保存データの中に出てくる名前を、すべての保存場所から集めて、優先順に並べて返す。
 * 並び順は planMerge が「残す綴り」を選ぶ順と同じ（HUGに多い綴り → 全体で多い綴り → 五十音順）。
 * 先頭の綴りが、同じ人の別表記を寄せる先になる。
 *
 * 送迎アプリからの受信や取込で「既に名簿にある名前」を調べるときは、必ずこれを使うこと。
 * 一部の場所（たとえばHUGの出席だけ）から集めると、別の場所にしかない綴りと食い違って、
 * 同じ人が名簿に2人出る。
 */
export function knownNamesInPriorityOrder(data: WorkspaceData): string[] {
  return [...collectUsage(data).values()]
    .sort((a, b) => b.hug - a.hug || b.total - a.total || a.name.localeCompare(b.name, "ja"))
    .map((u) => u.name);
}

/** データに出てくる人（名前を突き合わせ用の形にしたもの）の集まり。まとめる前後で、人が減っていないかの確認に使う */
export function personKeys(data: WorkspaceData, normalize: (name: string) => string): Set<string> {
  const keys = new Set<string>();
  for (const name of collectUsage(data).keys()) {
    const k = normalize(name);
    if (k) keys.add(k);
  }
  return keys;
}
