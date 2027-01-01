import { supabase } from './supabase';
import { resolveLiveColumns } from './settings';

// All attendance + roster data lives in hidden sync rows inside the working
// `receipts` table. Each sync row gets a UNIQUE NEGATIVE bill_no so it can
// never collide with a real receipt's bill number, and every write is
// mirrored to localStorage so the app keeps working offline.

// Unique negative bill numbers (one per sync row type — never conflicts with
// real receipts, which use positive bill numbers).
export const SYNC_BILL_ROSTER = '-9001';
export const SYNC_BILL_TATT = '-9002';
export const SYNC_BILL_SATT = '-9003';

// Internal student_name markers kept so sync rows are also excluded from
// any student-name based list or search.
const SYNC_STUDENTS = '__SYNC__students';
const SYNC_TATT = '__SYNC__tatt';
const SYNC_SATT = '__SYNC__satt';

// ---- Sync failure notifications ----
// Screens subscribe to show a visible toast/banner when a cloud write fails.
type SyncErrorListener = (message: string) => void;
const syncErrorListeners = new Set<SyncErrorListener>();

export function onSyncError(listener: SyncErrorListener): () => void {
  syncErrorListeners.add(listener);
  return () => syncErrorListeners.delete(listener);
}

function reportSyncError(context: string, message: string): void {
  const text = `${context}: ${message}`;
  for (const l of syncErrorListeners) l(text);
}

const LS_STUDENTS = 'ssa_sync_students_v1';
const LS_TATT = 'ssa_sync_tatt_v1';
const LS_SATT = 'ssa_sync_satt_v1';
const ROSTER_DATE = '1970-01-01';

export type AttendanceStatus = 'present' | 'absent';

export interface TeacherAttendance {
  id: string;
  att_date: string;
  class: string;
  teacher_name: string;
  is_substitute: boolean;
  note: string;
  created_at: string;
}

export interface StudentAttendance {
  id: string;
  att_date: string;
  class: string;
  student_id: string | null;
  student_name: string;
  status: AttendanceStatus;
  teacher_name: string;
  in_time?: string;
  out_time?: string;
  created_at: string;
}

export interface StudentRecord {
  id: string;
  name: string;
  standard: string;
  guardian_name: string;
  guardian_mobile: string;
  created_at: string;
}

// ---------- localStorage mirror ----------

function lsGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // corrupted mirror — reset below
  }
  return fallback;
}

function lsSet<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full/unavailable — cloud is the source of truth
  }
}

// ---------- hidden sync-row helpers (inside `receipts`) ----------

interface SyncRow {
  id: string;
  bill_date: string;
  months: string;
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function readSyncRows(billNo: string, dates?: string[]): Promise<SyncRow[]> {
  const cols = await resolveLiveColumns();
  let q = supabase
    .from('receipts')
    .select(`id, ${cols.dateCol}, ${cols.monthsCol}`)
    .eq(cols.billNo, billNo);
  if (dates && dates.length > 0 && cols.dateCol) q = q.in(cols.dateCol, dates);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data || []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    bill_date: String(r[cols.dateCol] || '').slice(0, 10),
    months: String(r[cols.monthsCol] ?? '[]'),
  }));
}

// Writes one hidden sync row. There is exactly ONE row per (billNo, date):
// found -> update in place; missing -> insert. Any failure is reported
// through onSyncError so the UI can show a visible banner.
async function writeSyncRow(
  billNo: string,
  studentName: string,
  billDate: string,
  months: string,
  context: string
): Promise<boolean> {
  try {
    const cols = await resolveLiveColumns();
    const { data: selData, error: selError } = await supabase
      .from('receipts')
      .select('id')
      .eq(cols.billNo, billNo)
      .eq(cols.dateCol, billDate)
      .limit(1)
      .maybeSingle();
    if (selError) {
      reportSyncError(context, selError.message);
      return false;
    }
    if (selData) {
      const { error } = await supabase
        .from('receipts')
        .update({ [cols.monthsCol]: months })
        .eq('id', (selData as unknown as { id: string }).id);
      if (error) reportSyncError(context, error.message);
      return !error;
    }
    const payload: Record<string, unknown> = {
      [cols.billNo]: billNo,
      [cols.dateCol]: billDate,
      [cols.studentName]: studentName,
      [cols.paymentMode]: 'cash',
      [cols.amountPaid]: 0,
      [cols.remainingDues]: 0,
      [cols.totalAmount]: 0,
    };
    if (cols.classCol) payload[cols.classCol] = '';
    if (cols.guardianCol) payload[cols.guardianCol] = '';
    payload[cols.monthsCol] = months;
    if (cols.dueCol) payload[cols.dueCol] = '';
    const { error: insertError } = await supabase.from('receipts').insert(payload);
    if (insertError) reportSyncError(context, insertError.message);
    return !insertError;
  } catch (e) {
    reportSyncError(context, e instanceof Error ? e.message : 'Network error');
    return false;
  }
}

// ---------- Students roster ----------

export async function fetchStudents(): Promise<StudentRecord[]> {
  try {
    const rows = await readSyncRows(SYNC_BILL_ROSTER);
    if (rows.length > 0) {
      const parsed = JSON.parse(rows[0].months || '[]') as StudentRecord[];
      lsSet(LS_STUDENTS, parsed);
      return filterExcluded(parsed);
    }
  } catch {
    // cloud unreachable — use the local mirror
  }
  return filterExcluded(lsGet<StudentRecord[]>(LS_STUDENTS, []));
}

export async function upsertStudent(
  s: Omit<StudentRecord, 'created_at'>
): Promise<void> {
  const list = lsGet<StudentRecord[]>(LS_STUDENTS, []);
  const nameKey = s.name.trim().toLowerCase();
  const idx = s.id
    ? list.findIndex((x) => x.id === s.id)
    : list.findIndex(
        (x) => x.name.trim().toLowerCase() === nameKey && x.standard === s.standard
      );
  const record: StudentRecord = {
    id: idx >= 0 ? list[idx].id : s.id || newId(),
    name: s.name.trim(),
    standard: s.standard,
    guardian_name: s.guardian_name.trim(),
    guardian_mobile: s.guardian_mobile.trim(),
    created_at: idx >= 0 ? list[idx].created_at : new Date().toISOString(),
  };
  if (idx >= 0) list[idx] = record;
  else list.push(record);
  lsSet(LS_STUDENTS, list);
  await writeSyncRow(SYNC_BILL_ROSTER, SYNC_STUDENTS, ROSTER_DATE, JSON.stringify(list), 'Student roster sync failed');
}

export async function deleteStudent(id: string): Promise<void> {
  const list = lsGet<StudentRecord[]>(LS_STUDENTS, []).filter((x) => x.id !== id);
  lsSet(LS_STUDENTS, list);
  await writeSyncRow(SYNC_BILL_ROSTER, SYNC_STUDENTS, ROSTER_DATE, JSON.stringify(list), 'Student roster sync failed');
}

// Class names can vary across older data ("Nur" vs "Nursery"). Compare
// through a normalizer so class filters stay strict without hiding students.
export function normClass(c: string): string {
  const v = (c || '').trim().toLowerCase();
  if (v === 'nursery') return 'nur';
  return v;
}

export function sameClass(a: string, b: string): boolean {
  return normClass(a) === normClass(b);
}

// ---------- Hidden exclusion list (deleted students) ----------
// Deleting a student must be permanent: old receipts and saved attendance
// would otherwise re-add them to the class list on every load. Excluded
// (name, class) keys live in their own hidden sync row (-9004).
export const SYNC_BILL_EXCL = '-9004';
const SYNC_EXCL = '__SYNC__excluded';
const LS_EXCL = 'ssa_sync_excluded_v1';

export function exclusionKeyOf(name: string, standard: string): string {
  return `${normClass(standard)}|${name.trim().toLowerCase()}`;
}

function filterExcluded(list: StudentRecord[]): StudentRecord[] {
  const excl = new Set(lsGet<string[]>(LS_EXCL, []));
  return list.filter((s) => !excl.has(exclusionKeyOf(s.name, s.standard)));
}

export async function fetchExcludedKeys(): Promise<string[]> {
  try {
    const rows = await readSyncRows(SYNC_BILL_EXCL);
    if (rows.length > 0) {
      const parsed = JSON.parse(rows[0].months || '[]') as string[];
      lsSet(LS_EXCL, parsed);
      return parsed;
    }
  } catch {
    // cloud unreachable — use the local mirror
  }
  return lsGet<string[]>(LS_EXCL, []);
}

export async function addExcludedKey(key: string): Promise<void> {
  const list = lsGet<string[]>(LS_EXCL, []);
  if (!list.includes(key)) {
    list.push(key);
    lsSet(LS_EXCL, list);
  }
  await writeSyncRow(SYNC_BILL_EXCL, SYNC_EXCL, ROSTER_DATE, JSON.stringify(lsGet<string[]>(LS_EXCL, [])), 'Student exclusion sync failed');
}

// ---------- Teacher attendance (Step A) ----------

export async function fetchTeacherAttendance(dates: string[]): Promise<TeacherAttendance[]> {
  if (dates.length === 0) return [];
  try {
    const rows = await readSyncRows(SYNC_BILL_TATT, dates);
    const mirror = lsGet<Record<string, TeacherAttendance[]>>(LS_TATT, {});
    const out: TeacherAttendance[] = [];
    for (const row of rows) {
      const dayList = JSON.parse(row.months || '[]') as TeacherAttendance[];
      mirror[row.bill_date] = dayList;
      out.push(...dayList);
    }
    lsSet(LS_TATT, mirror);
    return out;
  } catch {
    const mirror = lsGet<Record<string, TeacherAttendance[]>>(LS_TATT, {});
    return dates.flatMap((d) => mirror[d] || []);
  }
}

export async function saveTeacherAttendance(t: {
  att_date: string;
  class: string;
  teacher_name: string;
  is_substitute: boolean;
  note: string;
}): Promise<TeacherAttendance> {
  const mirror = lsGet<Record<string, TeacherAttendance[]>>(LS_TATT, {});
  const dayList = mirror[t.att_date] || [];
  const idx = dayList.findIndex((x) => x.class === t.class);
  const record: TeacherAttendance = {
    id: idx >= 0 ? dayList[idx].id : newId(),
    att_date: t.att_date,
    class: t.class,
    teacher_name: t.teacher_name.trim(),
    is_substitute: !!t.is_substitute,
    note: t.note.trim(),
    created_at: idx >= 0 ? dayList[idx].created_at : new Date().toISOString(),
  };
  if (idx >= 0) dayList[idx] = record;
  else dayList.push(record);
  mirror[t.att_date] = dayList;
  lsSet(LS_TATT, mirror);
  await writeSyncRow(SYNC_BILL_TATT, SYNC_TATT, t.att_date, JSON.stringify(dayList), 'Teacher attendance sync failed');
  return record;
}

// ---------- Student attendance (Step B) ----------

export async function fetchStudentAttendance(dates?: string[]): Promise<StudentAttendance[]> {
  try {
    const rows = await readSyncRows(SYNC_BILL_SATT, dates);
    const mirror = lsGet<Record<string, StudentAttendance[]>>(LS_SATT, {});
    const out: StudentAttendance[] = [];
    for (const row of rows) {
      const dayList = JSON.parse(row.months || '[]') as StudentAttendance[];
      mirror[row.bill_date] = dayList;
      out.push(...dayList);
    }
    lsSet(LS_SATT, mirror);
    return out;
  } catch {
    const mirror = lsGet<Record<string, StudentAttendance[]>>(LS_SATT, {});
    if (dates && dates.length > 0) {
      return dates.flatMap((d) => mirror[d] || []);
    }
    return Object.values(mirror).flat();
  }
}

export async function saveStudentAttendance(rows: {
  att_date: string;
  class: string;
  student_id: string | null;
  student_name: string;
  status: AttendanceStatus;
  teacher_name: string;
  in_time?: string;
  out_time?: string;
}[]): Promise<void> {
  if (rows.length === 0) return;
  const mirror = lsGet<Record<string, StudentAttendance[]>>(LS_SATT, {});
  const touched = new Set<string>();
  for (const r of rows) {
    touched.add(r.att_date);
    const dayList = mirror[r.att_date] || [];
    const nameKey = r.student_name.trim().toLowerCase();
    const idx = dayList.findIndex(
      (x) => x.class === r.class && x.student_name.trim().toLowerCase() === nameKey
    );
    const record: StudentAttendance = {
      id: idx >= 0 ? dayList[idx].id : newId(),
      att_date: r.att_date,
      class: r.class,
      student_id: r.student_id,
      student_name: r.student_name,
      status: r.status === 'absent' ? 'absent' : 'present',
      teacher_name: r.teacher_name || '',
      in_time: r.in_time ?? (idx >= 0 ? dayList[idx].in_time : undefined),
      out_time: r.out_time ?? (idx >= 0 ? dayList[idx].out_time : undefined),
      created_at: idx >= 0 ? dayList[idx].created_at : new Date().toISOString(),
    };
    if (idx >= 0) dayList[idx] = record;
    else dayList.push(record);
    mirror[r.att_date] = dayList;
  }
  lsSet(LS_SATT, mirror);
  for (const d of touched) {
    await writeSyncRow(SYNC_BILL_SATT, SYNC_SATT, d, JSON.stringify(mirror[d] || []), 'Attendance sync failed');
  }
}

export async function deleteStudentAttendance(id: string): Promise<void> {
  const mirror = lsGet<Record<string, StudentAttendance[]>>(LS_SATT, {});
  for (const [date, dayList] of Object.entries(mirror)) {
    const filtered = dayList.filter((x) => x.id !== id);
    if (filtered.length !== dayList.length) {
      mirror[date] = filtered;
      lsSet(LS_SATT, mirror);
      await writeSyncRow(SYNC_BILL_SATT, SYNC_SATT, date, JSON.stringify(filtered), 'Attendance sync failed');
      return;
    }
  }
}

// ---------- Stats & messages ----------

export interface AttendanceStats {
  totalDays: number;
  present: number;
  absent: number;
  percent: number;
  log: StudentAttendance[];
}

export function attendanceStats(log: StudentAttendance[]): AttendanceStats {
  const present = log.filter((l) => l.status === 'present').length;
  const total = log.length;
  return {
    totalDays: total,
    present,
    absent: total - present,
    percent: total === 0 ? 0 : Math.round((present / total) * 1000) / 10,
    log: [...log].sort((a, b) => b.att_date.localeCompare(a.att_date)),
  };
}

export function attendanceAlertMessage(s: {
  student_name: string;
  class: string;
  status: AttendanceStatus;
  att_date: string;
  in_time?: string;
}): string {
  const d = new Date(s.att_date + 'T00:00:00');
  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  if (s.status === 'present') {
    return `Namaste, your child ${s.student_name} (Class ${s.class}) has safely arrived at Shiksha Sagar Academy at ${s.in_time || 'school time'} today (${dateStr}).`;
  }
  return `नमस्ते, आपका बच्चा ${s.student_name} (Class ${s.class}) आज दिनांक ${dateStr} को Shiksha Sagar Academy में अनुपस्थित (Absent) है।`;
}

export function departureMessage(s: {
  student_name: string;
  class: string;
  guardian_name?: string;
  out_time: string;
  att_date: string;
}): string {
  const d = new Date(s.att_date + 'T00:00:00');
  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const guardian = s.guardian_name?.trim();
  return `Namaste${guardian ? ` ${guardian}` : ''}, your child ${s.student_name} (Class ${s.class}) has safely departed from Shiksha Sagar Academy for home at ${s.out_time} today (${dateStr}).`;
}

export function whatsappUrl(text: string, mobile?: string): string {
  const base = mobile
    ? `https://wa.me/${mobile.replace(/[^0-9]/g, '')}`
    : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}
