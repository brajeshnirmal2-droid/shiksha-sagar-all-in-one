import { supabase } from './supabase';
import { resolveSyncColumns } from './settings';

// All attendance + roster data lives in hidden sync rows inside the working
// `receipts` table (the one collection the Data API reliably exposes in this
// project). Sync rows are excluded from every receipt list/total by their
// bill_no and student_name markers, and every write is mirrored to
// localStorage so the app keeps working even when the cloud is unreachable.

export const SYNC_BILL_NO = '__SYNC__';
const SYNC_STUDENTS = '__SYNC__students';
const SYNC_TATT = '__SYNC__tatt';
const SYNC_SATT = '__SYNC__satt';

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

async function readSyncRows(studentName: string, dates?: string[]): Promise<SyncRow[]> {
  const { monthsCol } = await resolveSyncColumns();
  let q = supabase
    .from('receipts')
    .select(`id, bill_date, ${monthsCol}`)
    .eq('bill_no', SYNC_BILL_NO)
    .eq('student_name', studentName);
  if (dates && dates.length > 0) q = q.in('bill_date', dates);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data || []) as unknown as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    bill_date: String(r.bill_date || '').slice(0, 10),
    months: String(r[monthsCol] ?? '[]'),
  }));
}

async function writeSyncRow(
  studentName: string,
  billDate: string,
  months: string
): Promise<boolean> {
  const { monthsCol } = await resolveSyncColumns();
  const { data } = await supabase
    .from('receipts')
    .select('id')
    .eq('bill_no', SYNC_BILL_NO)
    .eq('student_name', studentName)
    .eq('bill_date', billDate)
    .limit(1)
    .maybeSingle();
  if (data) {
    const { error } = await supabase
      .from('receipts')
      .update({ [monthsCol]: months })
      .eq('id', (data as unknown as { id: string }).id);
    return !error;
  }
  const payload: Record<string, unknown> = {
    bill_no: SYNC_BILL_NO,
    bill_date: billDate,
    student_name: studentName,
    standard: '',
    guardian_name: '',
    payment_mode: 'cash',
    amount_paid: 0,
    remaining_dues: 0,
    total_amount: 0,
  };
  payload[monthsCol] = months;
  const { error } = await supabase.from('receipts').insert(payload);
  return !error;
}

// ---------- Students roster ----------

export async function fetchStudents(): Promise<StudentRecord[]> {
  try {
    const rows = await readSyncRows(SYNC_STUDENTS);
    if (rows.length > 0) {
      const parsed = JSON.parse(rows[0].months || '[]') as StudentRecord[];
      lsSet(LS_STUDENTS, parsed);
      return parsed;
    }
  } catch {
    // cloud unreachable — use the local mirror
  }
  return lsGet<StudentRecord[]>(LS_STUDENTS, []);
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
  try {
    await writeSyncRow(SYNC_STUDENTS, ROSTER_DATE, JSON.stringify(list));
  } catch {
    // mirror already updated — next successful save will sync
  }
}

export async function deleteStudent(id: string): Promise<void> {
  const list = lsGet<StudentRecord[]>(LS_STUDENTS, []).filter((x) => x.id !== id);
  lsSet(LS_STUDENTS, list);
  try {
    await writeSyncRow(SYNC_STUDENTS, ROSTER_DATE, JSON.stringify(list));
  } catch {
    // mirror already updated
  }
}

// ---------- Teacher attendance (Step A) ----------

export async function fetchTeacherAttendance(dates: string[]): Promise<TeacherAttendance[]> {
  if (dates.length === 0) return [];
  try {
    const rows = await readSyncRows(SYNC_TATT, dates);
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
  try {
    await writeSyncRow(SYNC_TATT, t.att_date, JSON.stringify(dayList));
  } catch {
    // mirror already updated
  }
  return record;
}

// ---------- Student attendance (Step B) ----------

export async function fetchStudentAttendance(dates?: string[]): Promise<StudentAttendance[]> {
  try {
    const rows = await readSyncRows(SYNC_SATT, dates);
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
      created_at: idx >= 0 ? dayList[idx].created_at : new Date().toISOString(),
    };
    if (idx >= 0) dayList[idx] = record;
    else dayList.push(record);
    mirror[r.att_date] = dayList;
  }
  lsSet(LS_SATT, mirror);
  for (const d of touched) {
    try {
      await writeSyncRow(SYNC_SATT, d, JSON.stringify(mirror[d] || []));
    } catch {
      // mirror already updated
    }
  }
}

export async function deleteStudentAttendance(id: string): Promise<void> {
  const mirror = lsGet<Record<string, StudentAttendance[]>>(LS_SATT, {});
  for (const [date, dayList] of Object.entries(mirror)) {
    const filtered = dayList.filter((x) => x.id !== id);
    if (filtered.length !== dayList.length) {
      mirror[date] = filtered;
      lsSet(LS_SATT, mirror);
      try {
        await writeSyncRow(SYNC_SATT, date, JSON.stringify(filtered));
      } catch {
        // mirror already updated
      }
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
}): string {
  const statusEn = s.status === 'present' ? 'Present' : 'Absent';
  const statusHi = s.status === 'present' ? 'उपस्थित' : 'अनुपस्थित';
  const d = new Date(s.att_date + 'T00:00:00');
  const dateStr = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return `नमस्ते, आपका बच्चा ${s.student_name} (Class ${s.class}) आज दिनांक ${dateStr} को Shiksha Sagar Academy में ${statusHi} (${statusEn}) है।`;
}

export function whatsappUrl(text: string, mobile?: string): string {
  const base = mobile
    ? `https://wa.me/${mobile.replace(/[^0-9]/g, '')}`
    : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}
