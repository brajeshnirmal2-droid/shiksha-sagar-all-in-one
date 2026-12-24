import { supabase } from './supabase';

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

export async function fetchStudents(): Promise<StudentRecord[]> {
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .order('standard')
    .order('name');
  if (error) throw new Error(error.message);
  return ((data || []) as unknown as StudentRecord[]).map((s) => ({
    ...s,
    name: s.name || '',
    standard: s.standard || '',
    guardian_name: s.guardian_name || '',
    guardian_mobile: s.guardian_mobile || '',
  }));
}

export async function upsertStudent(
  s: Omit<StudentRecord, 'created_at'>
): Promise<void> {
  const { error } = await supabase.from('students').upsert(
    {
      id: s.id || undefined,
      name: s.name.trim(),
      standard: s.standard,
      guardian_name: s.guardian_name.trim(),
      guardian_mobile: s.guardian_mobile.trim(),
    },
    { onConflict: 'name,standard' }
  );
  if (error) throw new Error(error.message);
}

export async function deleteStudent(id: string): Promise<void> {
  const { error } = await supabase.from('students').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function fetchTeacherAttendance(dates: string[]): Promise<TeacherAttendance[]> {
  if (dates.length === 0) return [];
  const { data, error } = await supabase
    .from('teacher_attendance')
    .select('*')
    .in('att_date', dates);
  if (error) throw new Error(error.message);
  return ((data || []) as unknown as TeacherAttendance[]).map((t) => ({
    ...t,
    is_substitute: !!t.is_substitute,
    note: t.note || '',
  }));
}

export async function saveTeacherAttendance(t: {
  att_date: string;
  class: string;
  teacher_name: string;
  is_substitute: boolean;
  note: string;
}): Promise<TeacherAttendance> {
  const { data, error } = await supabase
    .from('teacher_attendance')
    .upsert(
      { ...t, teacher_name: t.teacher_name.trim() },
      { onConflict: 'att_date,class' }
    )
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Teacher attendance could not be saved.');
  const row = data as unknown as TeacherAttendance;
  return { ...row, is_substitute: !!row.is_substitute, note: row.note || '' };
}

export async function fetchStudentAttendance(dates?: string[]): Promise<StudentAttendance[]> {
  let query = supabase.from('student_attendance').select('*');
  if (dates && dates.length > 0) query = query.in('att_date', dates);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return ((data || []) as unknown as StudentAttendance[]).map((s) => ({
    ...s,
    status: s.status === 'absent' ? 'absent' : 'present',
    teacher_name: s.teacher_name || '',
  }));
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
  const { error } = await supabase
    .from('student_attendance')
    .upsert(rows, { onConflict: 'att_date,class,student_name' });
  if (error) throw new Error(error.message);
}

export async function deleteStudentAttendance(id: string): Promise<void> {
  const { error } = await supabase.from('student_attendance').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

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
