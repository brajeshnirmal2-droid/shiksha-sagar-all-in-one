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

// Reads settings from the marker row inside the receipts table — the one
// channel visible on every device despite the project's stale schema cache.
// Always picks the most recently updated marker row, then mirrors it locally.
// Falls back to the local mirror (or defaults) when unreachable.
export async function fetchSettings(): Promise<{ settings: SchoolSettings; source: 'cloud' | 'local' }> {
  try {
    const { data, error } = await supabase
      .from('receipts')
      .select('months')
      .eq('bill_no', SETTINGS_BILL_NO)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data) {
      const parsed = parseMarkerMonths(
        (data as unknown as { months: string | null }).months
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
    const { data, error: selErr } = await supabase
      .from('receipts')
      .select('id')
      .eq('bill_no', SETTINGS_BILL_NO);
    if (selErr) return fail(selErr.message);
    const rows = ((data || []) as unknown as { id: string }[]);
    if (rows.length > 0) {
      const updates = await Promise.all(
        rows.map((row) =>
          supabase.from('receipts').update({ months: monthsValue }).eq('id', row.id)
        )
      );
      const firstError = updates.find((u) => u.error)?.error;
      return firstError
        ? fail(firstError.message)
        : { ok: true, cloud: true, error: '' };
    }
    const { error: insertError } = await supabase.from('receipts').insert({
      bill_no: SETTINGS_BILL_NO,
      bill_date: '1970-01-01',
      student_name: '__SETTINGS__',
      standard: '',
      guardian_name: '',
      months: monthsValue,
      payment_mode: 'cash',
      amount_paid: 0,
      remaining_dues: 0,
      due_months: '',
      total_amount: 0,
    });
    return insertError
      ? fail(insertError.message)
      : { ok: true, cloud: true, error: '' };
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Unknown network error.');
  }
}
