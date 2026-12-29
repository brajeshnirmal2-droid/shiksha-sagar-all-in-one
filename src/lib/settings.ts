import { supabase } from './supabase';

export interface SchoolSettings {
  adminPassword: string;
  staffPassword: string;
  teacherPassword: string;
  schoolName: string;
}

export const SETTINGS_BILL_NO = '__APP_SETTINGS__';

const LS_KEY = 'ssa_settings_v1';

export const DEFAULT_SETTINGS: SchoolSettings = {
  adminPassword: 'admin123',
  staffPassword: 'shiksha123',
  teacherPassword: 'teacher123',
  schoolName: 'Shiksha Sagar Academy',
};

export function loadLocalSettings(): SchoolSettings {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SchoolSettings>;
      return {
        adminPassword: parsed.adminPassword || DEFAULT_SETTINGS.adminPassword,
        staffPassword: parsed.staffPassword || DEFAULT_SETTINGS.staffPassword,
        teacherPassword: parsed.teacherPassword || DEFAULT_SETTINGS.teacherPassword,
        schoolName: parsed.schoolName || DEFAULT_SETTINGS.schoolName,
      };
    }
  } catch {
    // corrupted local storage — fall through to defaults
  }
  return { ...DEFAULT_SETTINGS };
}

function saveLocalSettings(s: SchoolSettings) {
  localStorage.setItem(LS_KEY, JSON.stringify(s));
}

function parseMarkerMonths(months: string | null | undefined): SchoolSettings | null {
  if (!months) return null;
  const [admin, staff, school, teacher] = months.split('|');
  if (!admin || !staff) return null;
  return {
    adminPassword: admin,
    staffPassword: staff,
    teacherPassword: teacher || DEFAULT_SETTINGS.teacherPassword,
    schoolName: school || DEFAULT_SETTINGS.schoolName,
  };
}

// The live receipts table's real column names can differ from the migration
// files (e.g. `date` vs `bill_date`, `class` vs `standard`), and the schema
// cache may not reflect either. Detect every column once per session by
// probing candidates, seeded with the names the working receipt flow uses,
// so hidden sync rows only ever touch columns that actually exist.
export interface LiveColumns {
  billNo: string;
  dateCol: string;
  studentName: string;
  classCol: string;
  guardianCol: string;
  monthsCol: string;
  dueCol: string;
  paymentMode: string;
  amountPaid: string;
  remainingDues: string;
  totalAmount: string;
  createdAt: string;
}

let liveCols: LiveColumns | null = null;

async function firstExistingColumn(candidates: string[]): Promise<string> {
  for (const c of candidates) {
    const { error } = await supabase.from('receipts').select(c).limit(1);
    if (!error) return c;
  }
  return '';
}

export async function resolveLiveColumns(): Promise<LiveColumns> {
  if (liveCols) return liveCols;
  const [dateCol, classCol, monthsCol, dueCol] = await Promise.all([
    firstExistingColumn(['date', 'bill_date']),
    firstExistingColumn(['class', 'standard']),
    firstExistingColumn(['fees_paid_months', 'months']),
    firstExistingColumn(['pending_dues_months', 'fees_due_months', 'due_months']),
  ]);
  liveCols = {
    billNo: 'bill_no',
    dateCol,
    studentName: 'student_name',
    classCol,
    guardianCol: 'guardian_name',
    monthsCol,
    dueCol,
    paymentMode: 'payment_mode',
    amountPaid: 'amount_paid',
    remainingDues: 'remaining_dues',
    totalAmount: 'total_amount',
    createdAt: 'created_at',
  };
  return liveCols;
}

// Reads settings from the marker row inside the receipts table — the one
// channel visible on every device despite the project's stale schema cache.
// Always picks the most recently updated marker row, then mirrors it locally.
// Falls back to the local mirror (or defaults) when unreachable.
export async function fetchSettings(): Promise<{ settings: SchoolSettings; source: 'cloud' | 'local' }> {
  try {
    const cols = await resolveLiveColumns();
    let q = supabase
      .from('receipts')
      .select(cols.monthsCol)
      .eq(cols.billNo, SETTINGS_BILL_NO);
    if (cols.createdAt) q = q.order(cols.createdAt, { ascending: false });
    const { data, error } = await q.limit(1).maybeSingle();
    if (!error && data) {
      const parsed = parseMarkerMonths(
        (data as unknown as Record<string, string | null>)[cols.monthsCol]
      );
      if (parsed) {
        saveLocalSettings(parsed);
        return { settings: parsed, source: 'cloud' };
      }
    }
  } catch {
    // not reachable — fall through to local
  }
  return { settings: loadLocalSettings(), source: 'local' };
}

// Saves to the marker row so every device sees the new passwords at next
// login. Updates EVERY marker row (in case duplicates ever appeared) so no
// device can read a stale one, and mirrors locally for instant effect here.
export async function persistSettings(
  s: SchoolSettings
): Promise<{ ok: boolean; cloud: boolean; error: string }> {
  saveLocalSettings(s);
  const monthsValue = `${s.adminPassword}|${s.staffPassword}|${s.schoolName}|${s.teacherPassword}`;
  const fail = (error: string) => ({ ok: true, cloud: false, error });
  try {
    const cols = await resolveLiveColumns();
    const { data, error: selErr } = await supabase
      .from('receipts')
      .select('id')
      .eq(cols.billNo, SETTINGS_BILL_NO);
    if (selErr) return fail(selErr.message);
    const rows = ((data || []) as unknown as { id: string }[]);
    if (rows.length > 0) {
      const updates = await Promise.all(
        rows.map((row) =>
          supabase
            .from('receipts')
            .update({ [cols.monthsCol]: monthsValue })
            .eq('id', row.id)
        )
      );
      const firstError = updates.find((u) => u.error)?.error;
      return firstError
        ? fail(firstError.message)
        : { ok: true, cloud: true, error: '' };
    }
    const payload: Record<string, unknown> = {
      [cols.billNo]: SETTINGS_BILL_NO,
      [cols.studentName]: '__SETTINGS__',
      [cols.paymentMode]: 'cash',
      [cols.amountPaid]: 0,
      [cols.remainingDues]: 0,
      [cols.totalAmount]: 0,
    };
    if (cols.dateCol) payload[cols.dateCol] = '1970-01-01';
    if (cols.classCol) payload[cols.classCol] = '';
    if (cols.guardianCol) payload[cols.guardianCol] = '';
    payload[cols.monthsCol] = monthsValue;
    if (cols.dueCol) payload[cols.dueCol] = '';
    const { error: insertError } = await supabase.from('receipts').insert(payload);
    return insertError
      ? fail(insertError.message)
      : { ok: true, cloud: true, error: '' };
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Unknown network error.');
  }
}
