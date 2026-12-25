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

// The live receipts table's column for the months payload differs between
// environments (fees_paid_months vs months), and the schema cache may not
// reflect either. Probe once per session and cache which column actually
// exists so hidden sync rows always write to a real column.
interface SyncColumns {
  monthsCol: string;
  dueCol: string;
}

let syncCols: SyncColumns | null = null;

async function probeColumn(col: string): Promise<boolean> {
  const { error } = await supabase.from('receipts').select(col).limit(1);
  return !error;
}

export async function resolveSyncColumns(): Promise<SyncColumns> {
  if (syncCols) return syncCols;
  const monthsCandidates = ['fees_paid_months', 'months'];
  const dueCandidates = ['fees_due_months', 'due_months', 'pending_dues_months'];
  let monthsCol = 'fees_paid_months';
  for (const c of monthsCandidates) {
    if (await probeColumn(c)) {
      monthsCol = c;
      break;
    }
  }
  let dueCol = '';
  for (const c of dueCandidates) {
    if (await probeColumn(c)) {
      dueCol = c;
      break;
    }
  }
  syncCols = { monthsCol, dueCol };
  return syncCols;
}

// Reads settings from the marker row inside the receipts table — the one
// channel visible on every device despite the project's stale schema cache.
// Always picks the most recently updated marker row, then mirrors it locally.
// Falls back to the local mirror (or defaults) when unreachable.
export async function fetchSettings(): Promise<{ settings: SchoolSettings; source: 'cloud' | 'local' }> {
  try {
    const { monthsCol } = await resolveSyncColumns();
    const { data, error } = await supabase
      .from('receipts')
      .select(monthsCol)
      .eq('bill_no', SETTINGS_BILL_NO)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data) {
      const parsed = parseMarkerMonths(
        (data as unknown as Record<string, string | null>)[monthsCol]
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
    const { monthsCol, dueCol } = await resolveSyncColumns();
    const { data, error: selErr } = await supabase
      .from('receipts')
      .select('id')
      .eq('bill_no', SETTINGS_BILL_NO);
    if (selErr) return fail(selErr.message);
    const rows = ((data || []) as unknown as { id: string }[]);
    if (rows.length > 0) {
      const updates = await Promise.all(
        rows.map((row) =>
          supabase
            .from('receipts')
            .update({ [monthsCol]: monthsValue })
            .eq('id', row.id)
        )
      );
      const firstError = updates.find((u) => u.error)?.error;
      return firstError
        ? fail(firstError.message)
        : { ok: true, cloud: true, error: '' };
    }
    const payload: Record<string, unknown> = {
      bill_no: SETTINGS_BILL_NO,
      bill_date: '1970-01-01',
      student_name: '__SETTINGS__',
      standard: '',
      guardian_name: '',
      payment_mode: 'cash',
      amount_paid: 0,
      remaining_dues: 0,
      total_amount: 0,
    };
    payload[monthsCol] = monthsValue;
    if (dueCol) payload[dueCol] = '';
    const { error: insertError } = await supabase.from('receipts').insert(payload);
    return insertError
      ? fail(insertError.message)
      : { ok: true, cloud: true, error: '' };
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Unknown network error.');
  }
}
