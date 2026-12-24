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
// Falls back to the local mirror (or defaults) when unreachable.
export async function fetchSettings(): Promise<{ settings: SchoolSettings; source: 'cloud' | 'local' }> {
  try {
    const { data, error } = await supabase
      .from('receipts')
      .select('fees_paid_months')
      .eq('bill_no', SETTINGS_BILL_NO)
      .limit(1)
      .maybeSingle();
    const parsed = parseMarkerMonths(data?.fees_paid_months);
    if (!error && parsed) {
      saveLocalSettings(parsed);
      return { settings: parsed, source: 'cloud' };
    }
  } catch {
    // not reachable — fall through to local
  }
  return { settings: loadLocalSettings(), source: 'local' };
}

// Saves to the marker row so every device sees the new passwords at next
// login. Always mirrors locally too, so this device takes effect instantly.
export async function persistSettings(s: SchoolSettings): Promise<{ ok: boolean; cloud: boolean }> {
  saveLocalSettings(s);
  const monthsValue = `${s.adminPassword}|${s.staffPassword}|${s.schoolName}|${s.teacherPassword}`;
  try {
    const { data, error } = await supabase
      .from('receipts')
      .select('bill_no')
      .eq('bill_no', SETTINGS_BILL_NO)
      .limit(1)
      .maybeSingle();
    if (error) return { ok: true, cloud: false };
    if (data) {
      const { error: updateError } = await supabase
        .from('receipts')
        .update({ fees_paid_months: monthsValue })
        .eq('bill_no', SETTINGS_BILL_NO);
      return { ok: true, cloud: !updateError };
    }
    const { error: insertError } = await supabase.from('receipts').insert({
      bill_no: SETTINGS_BILL_NO,
      date: '1970-01-01',
      student_name: '__SETTINGS__',
      class: '',
      guardian_name: '',
      fees_paid_months: monthsValue,
      payment_mode: 'Cash',
      amount_paid: 0,
      remaining_dues: 0,
      pending_dues_months: '',
      total_amount: 0,
    });
    return { ok: true, cloud: !insertError };
  } catch {
    return { ok: true, cloud: false };
  }
}
