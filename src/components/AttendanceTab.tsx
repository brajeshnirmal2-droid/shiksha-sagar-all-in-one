import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  User as UserIcon,
  CalendarDays, UserCheck, Lock, Unlock, Loader2, CheckCircle2, AlertCircle,
  NotebookPen, Users, Share2, Pencil, Trash2, Plus, Save, X, Search, Phone,
  LogOut,
} from 'lucide-react';
import { type Receipt, type Role, STANDARDS, formatDate } from '@/types/receipt';
import {
  type StudentRecord, type TeacherAttendance, type StudentAttendance,
  type AttendanceStatus, fetchStudents, upsertStudent, deleteStudent,
  fetchExcludedKeys, addExcludedKey, exclusionKeyOf,
  fetchTeacherAttendance, saveTeacherAttendance, fetchStudentAttendance,
  saveStudentAttendance, deleteStudentAttendance, attendanceAlertMessage,
  departureMessage, normClass, sameClass, whatsappUrl,
} from '@/lib/attendance';
import { parseSiblings } from '@/lib/students';
import { supabase } from '@/lib/supabase';

interface Props {
  role: Role;
  receipts: Receipt[];
  onOpenProfile: (name: string, standard: string, guardianName: string) => void;
}

interface DraftRow {
  student_id: string | null;
  student_name: string;
  status: AttendanceStatus;
  guardian_name: string;
  guardian_mobile: string;
  in_roster: boolean;
  in_time?: string;
  out_time?: string;
  existing_id?: string;
}

function nowTime(): string {
  return new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export default function AttendanceTab({ role, receipts, onOpenProfile }: Props) {
  const isAdmin = role === 'admin';
  const todayStr = new Date().toISOString().slice(0, 10);

  // Step A state
  const [attDate, setAttDate] = useState(todayStr);
  const [klass, setKlass] = useState(STANDARDS[0]);
  const [teacherName, setTeacherName] = useState('');
  const [isSubstitute, setIsSubstitute] = useState(false);
  const [absentTeacher, setAbsentTeacher] = useState('');
  const [substituteTeacher, setSubstituteTeacher] = useState('');
  const [note, setNote] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Step B state
  const [unlocked, setUnlocked] = useState<TeacherAttendance | null>(null);
  const [draft, setDraft] = useState<DraftRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // Data
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [history, setHistory] = useState<StudentAttendance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  // Admin roster editor
  const [editingStudent, setEditingStudent] = useState<Omit<StudentRecord, 'created_at'> | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<StudentRecord | null>(null);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [showRoster, setShowRoster] = useState(false);

  useEffect(() => {
    fetchExcludedKeys();
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [studentList, tAtt, sAtt] = await Promise.all([
        fetchStudents(),
        fetchTeacherAttendance([attDate]),
        fetchStudentAttendance(),
      ]);
      setStudents(studentList);
      setHistory(sAtt);
      const existing = tAtt.find((t) => sameClass(t.class, klass)) || null;
      setUnlocked(existing);
      setSavedAt(
        existing && sAtt.some((a) => sameClass(a.class, klass) && a.att_date === attDate)
          ? 'saved'
          : null
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load attendance data.');
    }
    setLoading(false);
  }, [attDate, klass]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Effective class list: the saved roster PLUS every unique student seen in
  // past attendance or fee receipts, so nobody disappears from a class list
  // just because they were never formally added to the roster.
  const classRoster = useMemo(() => {
    const map = new Map<string, { record: StudentRecord; auto: boolean }>();
    const keyOf = (name: string, standard: string) =>
      `${normClass(standard)}|${name.trim().toLowerCase()}`;
    // Roster entries win: auto-discovered rows never override a saved record.
    for (const s of students) {
      const k = keyOf(s.name, s.standard);
      if (!map.has(k)) map.set(k, { record: s, auto: false });
    }
    for (const a of history) {
      const k = keyOf(a.student_name, a.class);
      if (!map.has(k)) {
        map.set(k, {
          record: { id: '', name: a.student_name.trim(), standard: a.class, guardian_name: '', guardian_mobile: '', created_at: '' },
          auto: true,
        });
      }
    }
    for (const r of receipts) {
      const k = keyOf(r.student_name, r.standard);
      if (!map.has(k)) {
        map.set(k, {
          record: { id: '', name: r.student_name.trim(), standard: r.standard, guardian_name: r.guardian_name, guardian_mobile: '', created_at: '' },
          auto: true,
        });
      }
    }
    return Array.from(map.values())
      .filter((e) => sameClass(e.record.standard, klass))
      .sort((a, b) => a.record.name.localeCompare(b.record.name));
  }, [students, history, receipts, klass]);

  // Rebuild the marking list whenever data, class or date changes. Rows saved
  // for this date keep their stored status; new rows default to Present.
  useEffect(() => {
    const dayRows = history.filter(
      (a) => sameClass(a.class, klass) && a.att_date === attDate
    );
    setDraft(
      classRoster.map(({ record, auto }) => {
        const existingRow = dayRows.find(
          (a) => a.student_name.trim().toLowerCase() === record.name.trim().toLowerCase()
        );
        return {
          student_id: record.id || null,
          student_name: record.name,
          status: existingRow ? existingRow.status : ('present' as AttendanceStatus),
          guardian_name: record.guardian_name,
          guardian_mobile: record.guardian_mobile,
          in_roster: !auto,
          in_time: existingRow?.in_time,
          out_time: existingRow?.out_time,
          existing_id: existingRow?.id,
        };
      })
    );
  }, [classRoster, history, klass, attDate]);

  const handleUnlock = async () => {
    setError('');
    if (!teacherName.trim()) {
      setError('Please enter the Teacher Name (who is taking the class).');
      return;
    }
    setUnlocking(true);
    try {
      const record = await saveTeacherAttendance({
        att_date: attDate,
        class: klass,
        teacher_name: teacherName,
        is_substitute: isSubstitute,
        note: isSubstitute
          ? `Absent: ${absentTeacher.trim() || '—'} | Substitute: ${substituteTeacher.trim() || teacherName.trim()}`
          : note.trim(),
      });
      setUnlocked(record);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save teacher attendance.');
    }
    setUnlocking(false);
  };

  const handleSave = async () => {
    setError('');
    if (!unlocked) return;
    if (draft.length === 0) {
      setError('No students in this class. Add students to the roster first.');
      return;
    }
    setSaving(true);
    try {
      await saveStudentAttendance(
        draft.map((d) => ({
          att_date: attDate,
          class: klass,
          student_id: d.student_id,
          student_name: d.student_name,
          status: d.status,
          teacher_name: unlocked.teacher_name,
          in_time: d.status === 'present' ? d.in_time || nowTime() : undefined,
          out_time: d.out_time,
        }))
      );
      setHistory(await fetchStudentAttendance());
      setSavedAt(new Date().toLocaleTimeString('en-IN'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save attendance.');
    }
    setSaving(false);
  };

  const classHistory = useMemo(
    () =>
      history
        .filter((h) => sameClass(h.class, klass) && h.att_date === attDate)
        .sort((a, b) => a.student_name.localeCompare(b.student_name)),
    [history, klass, attDate]
  );

  const handleDeparture = (d: DraftRow) => {
    const t = d.out_time || nowTime();
    setDraft((prev) =>
      prev.map((row) =>
        row.student_name === d.student_name && row.student_id === d.student_id
          ? { ...row, out_time: t, in_time: row.in_time || t }
          : row
      )
    );
    saveStudentAttendance([
      {
        att_date: attDate,
        class: klass,
        student_id: d.student_id,
        student_name: d.student_name,
        status: 'present',
        teacher_name: unlocked?.teacher_name || '',
        in_time: d.in_time || t,
        out_time: t,
      },
    ])
      .then(() => loadAll())
      .catch(() => {});
  };

  // Rapid WhatsApp queue: one tap per guardian, in roster order.
  const [waQueueIdx, setWaQueueIdx] = useState<number | null>(null);
  const [waSentCount, setWaSentCount] = useState(0);

  const filteredDraft = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return draft;
    return draft.filter(
      (d) =>
        d.student_name.toLowerCase().includes(q) ||
        d.guardian_mobile.includes(q)
    );
  }, [draft, search]);

  const presentCount = draft.filter((d) => d.status === 'present').length;
  const absentCount = draft.length - presentCount;

  const waHref = useMemo(() => {
    if (waQueueIdx === null) return '';
    const d = filteredDraft[waQueueIdx];
    if (!d || d.status !== 'present') return '';
    return whatsappUrl(
      departureMessage({
        student_name: d.student_name,
        class: klass,
        guardian_name: d.guardian_name,
        out_time: d.out_time || nowTime(),
        att_date: attDate,
      }),
      d.guardian_mobile
    );
  }, [waQueueIdx, filteredDraft, klass, attDate]);

  const openWaQueue = () => {
    const next = filteredDraft.findIndex((d) => d.status === 'present');
    setWaQueueIdx(next >= 0 ? next : null);
  };

  const advanceWaQueue = () => {
    if (waQueueIdx === null) return;
    const current = filteredDraft[waQueueIdx];
    if (current) handleDeparture(current);
    setWaSentCount((c) => c + 1);
    const next = filteredDraft.findIndex(
      (d, i) => i > waQueueIdx && d.status === 'present'
    );
    setWaQueueIdx(next >= 0 ? next : null);
  };

  const handleSaveStudent = async () => {
    if (!editingStudent) return;
    if (!editingStudent.name.trim()) {
      setError('Student name is required.');
      return;
    }
    setError('');
    try {
      // Class change: update matching receipts so fees history follows the
      // student to the new class (roster-only records have no receipt rows).
      if (editingOriginal && editingOriginal.id && normClass(editingOriginal.standard) !== normClass(editingStudent.standard)) {
        await supabase
          .from('receipts')
          .update({ class: editingStudent.standard })
          .eq('student_name', editingOriginal.name)
          .eq('class', editingOriginal.standard);
      }
      await upsertStudent(editingStudent);
      // Keep sibling-derived roster entries in step when a name changes.
      if (editingOriginal && editingOriginal.name.trim().toLowerCase() !== editingStudent.name.trim().toLowerCase()) {
        const rows = await supabase
          .from('receipts')
          .select('id, student_name, class')
          .ilike('student_name', `%${editingOriginal.name}%`);
        if (!rows.error) {
          for (const r of rows.data || []) {
            const rec = r as unknown as { id: string; student_name: string; class: string };
            const sibs = parseSiblings(rec.student_name);
            const updated = sibs.map((s) =>
              s.name.trim().toLowerCase() === editingOriginal.name.trim().toLowerCase()
                ? { ...s, name: editingStudent.name.trim() }
                : s
            );
            const changed = updated.some((s, i) => s.name !== sibs[i].name);
            if (changed) {
              await supabase
                .from('receipts')
                .update({ student_name: rec.student_name.replace(editingOriginal.name, editingStudent.name.trim()) })
                .eq('id', rec.id);
            }
          }
        }
      }
      setEditingStudent(null);
      setEditingOriginal(null);
      setStudents(await fetchStudents());
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save student.');
    }
  };

  const handleDeleteStudent = async (s: StudentRecord) => {
    setError('');
    try {
      if (s.id) await deleteStudent(s.id);
      // Permanent exclusion: old receipts / saved marks must not resurrect
      // this student in the class list on future loads.
      await addExcludedKey(exclusionKeyOf(s.name, s.standard));
      setConfirmDeleteStudent(null);
      setStudents(await fetchStudents());
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete student.');
    }
  };

  const handleDeleteMark = async (id: string) => {
    setError('');
    try {
      await deleteStudentAttendance(id);
      setHistory(await fetchStudentAttendance());
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete attendance record.');
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Step A: Teacher attendance first */}
      <div className={`bg-white rounded-xl border-2 transition ${unlocked ? 'border-green-300' : 'border-amber-300'} p-4 sm:p-5`}>
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
            <UserCheck size={18} className={unlocked ? 'text-green-600' : 'text-amber-600'} />
            Step A: Teacher Attendance
          </h2>
          {unlocked ? (
            <span className="inline-flex items-center gap-1 bg-green-100 text-green-700 px-2.5 py-1 rounded-full text-xs font-semibold">
              <Unlock size={12} /> Class Unlocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full text-xs font-semibold">
              <Lock size={12} /> Locked
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Date</label>
            <input
              type="date"
              value={attDate}
              onChange={(e) => {
                setAttDate(e.target.value);
                setUnlocked(null);
                setTeacherName('');
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Class</label>
            <select
              value={klass}
              onChange={(e) => {
                setKlass(e.target.value);
                setUnlocked(null);
                setTeacherName('');
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            >
              {STANDARDS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Taking Class By (Teacher Name)</label>
            <input
              type="text"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              placeholder="Enter your name"
              className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            />
          </div>
        </div>

        <div className="mt-3">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={isSubstitute}
              onChange={(e) => setIsSubstitute(e.target.checked)}
              className="w-4 h-4 accent-red-600"
            />
            Acting as Substitute Teacher
          </label>
          {isSubstitute && (
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={absentTeacher}
                onChange={(e) => setAbsentTeacher(e.target.value)}
                placeholder="Absent Class Teacher"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
              <input
                type="text"
                value={substituteTeacher}
                onChange={(e) => setSubstituteTeacher(e.target.value)}
                placeholder="Substitute Teacher"
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleUnlock}
          disabled={unlocking}
          className="mt-4 w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold px-5 py-3 rounded-xl text-sm transition shadow-sm"
        >
          {unlocking ? (
            <><Loader2 size={16} className="animate-spin" /> Saving...</>
          ) : unlocked ? (
            <><CheckCircle2 size={16} /> Teacher Present — Update & Reload Class</>
          ) : (
            <><UserCheck size={16} /> Mark Teacher Present & Unlock Class</>
          )}
        </button>

        {unlocked && (
          <p className="mt-2 text-xs text-green-700 flex items-center gap-1.5">
            <CheckCircle2 size={13} />
            {unlocked.teacher_name} marked present for Class {klass} on {formatDate(attDate)}
            {unlocked.is_substitute ? ` (Substitute${unlocked.note ? `: ${unlocked.note}` : ''})` : ''}.
          </p>
        )}
      </div>

      {/* Step B: student attendance */}
      <div className={`bg-white rounded-xl border p-4 sm:p-5 transition ${unlocked ? 'border-gray-200' : 'border-gray-200 opacity-60'}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
            <Users size={18} className="text-red-600" />
            Step B: Student Attendance — Class {klass}
          </h2>
          <div className="flex items-center gap-2 text-xs">
            <span className="bg-green-100 text-green-700 px-2.5 py-1 rounded-full font-semibold">Present: {presentCount}</span>
            <span className="bg-red-100 text-red-700 px-2.5 py-1 rounded-full font-semibold">Absent: {absentCount}</span>
          </div>
        </div>

        {!unlocked ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-gray-400">
            <Lock size={36} className="mb-3 text-gray-300" />
            <p className="text-sm font-medium text-gray-500">Student list is locked</p>
            <p className="text-xs mt-1">Mark the teacher present above to unlock attendance.</p>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 size={24} className="text-red-500 animate-spin" />
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2 mb-3">
              <div className="relative flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student..."
                  className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowRoster((v) => !v)}
                className="flex items-center justify-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-semibold px-4 py-2.5 rounded-lg transition"
              >
                {isAdmin ? <><Pencil size={14} /> Manage Students</> : <><Plus size={14} /> Add Student</>}
              </button>
            </div>

            {/* Rapid WhatsApp queue */}
            {presentCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-3 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                {waQueueIdx !== null && waHref ? (
                  <>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noreferrer"
                      onClick={advanceWaQueue}
                      className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition"
                    >
                      <Share2 size={14} /> Send Next Guardian →
                    </a>
                    <button
                      type="button"
                      onClick={() => setWaQueueIdx(null)}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline"
                    >
                      Stop
                    </button>
                    <p className="text-xs text-blue-700">
                      Now: {filteredDraft[waQueueIdx]?.student_name}
                    </p>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={openWaQueue}
                    className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition"
                  >
                    <Share2 size={14} /> Send Next Guardian →
                  </button>
                )}
                <span className="inline-flex items-center gap-1 bg-white border border-blue-200 text-blue-700 text-xs font-bold px-2.5 py-1 rounded-full">
                  Sent ✓ {waSentCount}
                </span>
              </div>
            )}

            {showRoster && (
              <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 mb-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                    {isAdmin
                      ? `Student Roster — Class ${klass}`
                      : `Add a New Student to Class ${klass}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingStudent({ id: '', name: '', standard: klass, guardian_name: '', guardian_mobile: '' })}
                    className="flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                  >
                    <Plus size={13} /> Add Student
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-gray-100 rounded-lg bg-white border border-gray-100">
                  {classRoster.map(({ record: s, auto }) => (
                    <div key={`${s.id || s.name}-${s.standard}`} className="flex items-center justify-between px-3 py-2 text-sm">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(s.name, s.standard, s.guardian_name)}
                        className="min-w-0 text-left group"
                        title="Open student profile"
                      >
                        <p className="font-medium text-red-700 group-hover:underline truncate">
                          {s.name} <span className="text-xs text-gray-400">({s.standard})</span>
                          {auto && (
                            <span className="ml-1.5 align-middle inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700">
                              Auto
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-gray-400 truncate">Guardian: {s.guardian_name || '—'} {s.guardian_mobile && `| ${s.guardian_mobile}`}</p>
                      </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStudent({ id: s.id, name: s.name, standard: s.standard, guardian_name: s.guardian_name, guardian_mobile: s.guardian_mobile });
                                setEditingOriginal(s);
                              }}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteStudent(s)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                    </div>
                  ))}
                  {classRoster.length === 0 && (
                    <p className="text-xs text-gray-400 text-center py-4">No students for Class {klass} yet. Use "Add Student".</p>
                  )}
                </div>
              </div>
            )}

            {editingStudent && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-blue-800">
                    {editingStudent.id ? 'Edit Student' : 'Add Student'}
                  </p>
                  <button type="button" onClick={() => setEditingStudent(null)} className="text-blue-400 hover:text-blue-600">
                    <X size={16} />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={editingStudent.name}
                    onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
                    placeholder="Student Name"
                    className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                  />
                  <select
                    value={editingStudent.standard}
                    onChange={(e) => setEditingStudent({ ...editingStudent, standard: e.target.value })}
                    className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                  >
                    {STANDARDS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input
                    type="text"
                    value={editingStudent.guardian_name}
                    onChange={(e) => setEditingStudent({ ...editingStudent, guardian_name: e.target.value })}
                    placeholder="Guardian Name"
                    className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                  />
                  <input
                    type="tel"
                    value={editingStudent.guardian_mobile}
                    onChange={(e) => setEditingStudent({ ...editingStudent, guardian_mobile: e.target.value })}
                    placeholder="Guardian Mobile No. (e.g. 91XXXXXXXXXX)"
                    className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSaveStudent}
                    className="flex-1 flex items-center justify-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition"
                  >
                    <Save size={15} /> Save Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingStudent(null)}
                    className="px-4 py-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-semibold transition"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {filteredDraft.map((d) => {
                const idx = draft.findIndex((x) => x.student_name === d.student_name && x.student_id === d.student_id);
                const set = (patch: Partial<DraftRow>) => {
                  setDraft((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
                };
                return (
                  <div
                    key={`${d.student_id}-${d.student_name}`}
                    className={`flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 rounded-xl border px-3 py-2.5 transition ${
                      d.status === 'present' ? 'bg-green-50/60 border-green-200' : 'bg-red-50/60 border-red-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(d.student_name, klass, '')}
                        className="text-left"
                        title="Open student profile"
                      >
                        <p className="text-sm font-semibold text-red-700 hover:underline truncate">
                          {d.student_name}
                          {!d.in_roster && (
                            <span className="ml-1.5 align-middle inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700">
                              Not in Roster
                            </span>
                          )}
                        </p>
                      </button>
                      {d.guardian_mobile && (
                        <p className="text-xs text-gray-400 flex items-center gap-1"><Phone size={10} /> {d.guardian_mobile}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {d.out_time && (
                        <span className="hidden md:inline text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-2 py-1">
                          Out {d.out_time}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => set({ status: 'present' })}
                        disabled={!isAdmin && !!d.existing_id}
                        title={!isAdmin && d.existing_id ? 'Already saved for this date — only Admin can change it' : 'Mark Present'}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                          d.status === 'present' ? 'bg-green-600 text-white shadow-sm' : 'bg-white text-green-700 border border-green-300 hover:bg-green-50'
                        }`}
                      >
                        P
                      </button>
                      <button
                        type="button"
                        onClick={() => set({ status: 'absent' })}
                        disabled={!isAdmin && !!d.existing_id}
                        title={!isAdmin && d.existing_id ? 'Already saved for this date — only Admin can change it' : 'Mark Absent'}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                          d.status === 'absent' ? 'bg-red-600 text-white shadow-sm' : 'bg-white text-red-700 border border-red-300 hover:bg-red-50'
                        }`}
                      >
                        A
                      </button>
                      {d.status === 'present' && (
                        <>
                          <a
                            href={whatsappUrl(
                              departureMessage({
                                student_name: d.student_name,
                                class: klass,
                                guardian_name: d.guardian_name,
                                out_time: d.out_time || nowTime(),
                                att_date: attDate,
                              }),
                              d.guardian_mobile
                            )}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => handleDeparture(d)}
                            className={`flex items-center gap-1 text-white text-xs font-semibold px-2.5 py-2 rounded-lg transition whitespace-nowrap ${
                              d.out_time ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'
                            }`}
                            title={d.out_time ? `Departed at ${d.out_time} — tap to re-send WhatsApp` : 'Record departure & send WhatsApp to Guardian'}
                          >
                            <LogOut size={12} /> <span className="hidden sm:inline">Departure / Out</span><span className="sm:hidden">Out</span>
                          </a>
                          <a
                            href={whatsappUrl(
                              attendanceAlertMessage({
                                student_name: d.student_name,
                                class: klass,
                                status: d.status,
                                att_date: attDate,
                                in_time: d.in_time || nowTime(),
                              }),
                              d.guardian_mobile
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-2.5 py-2 rounded-lg transition whitespace-nowrap"
                            title="Send arrival WhatsApp to Guardian"
                          >
                            <Share2 size={12} /> <span className="hidden sm:inline">Arrival</span>
                          </a>
                        </>
                      )}
                      {d.status === 'absent' && (
                        <a
                          href={whatsappUrl(
                            attendanceAlertMessage({
                              student_name: d.student_name,
                              class: klass,
                              status: d.status,
                              att_date: attDate,
                            }),
                            d.guardian_mobile
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-2.5 py-2 rounded-lg transition whitespace-nowrap"
                          title="Send absence WhatsApp to Guardian"
                        >
                          <Share2 size={12} /> <span className="hidden sm:inline">WhatsApp Guardian</span><span className="sm:hidden">WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
              {filteredDraft.length === 0 && (
                <div className="text-center py-8 text-sm text-gray-400">
                  {search ? 'No student matches your search.' : `No students in Class ${klass}. Use "Add Student" to add one.`}
                </div>
              )}
            </div>

            {draft.length > 0 && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="mt-4 w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold px-5 py-3 rounded-xl text-sm transition shadow-sm"
              >
                {saving ? (
                  <><Loader2 size={16} className="animate-spin" /> Saving...</>
                ) : (
                  <><Save size={16} /> Save Attendance</>
                )}
              </button>
            )}
            {savedAt && (
              <p className="mt-2 text-xs text-green-700 flex items-center gap-1.5">
                <CheckCircle2 size={13} /> Attendance saved ({savedAt}). You can update and save again.
              </p>
            )}
          </>
        )}
      </div>

      {/* Delete student confirmation */}
      {confirmDeleteStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center justify-center w-10 h-10 bg-red-100 rounded-full">
                <Trash2 size={20} className="text-red-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-800">Delete {confirmDeleteStudent.name}?</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5">
              The student is removed from Class {confirmDeleteStudent.standard} permanently — old receipts and saved
              attendance marks stay intact, but the student will no longer appear in class lists.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDeleteStudent(null)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium px-4 py-2.5 rounded-lg text-sm transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteStudent(confirmDeleteStudent)}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-medium px-4 py-2.5 rounded-lg text-sm transition"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Today's class log */}
      {unlocked && classHistory.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2 mb-3">
            <CalendarDays size={15} className="text-red-600" /> Saved Marks — {formatDate(attDate)}, Class {klass}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {classHistory.map((h) => (
              <button
                type="button"
                key={h.id}
                onClick={() => onOpenProfile(h.student_name, klass, '')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition hover:ring-2 hover:ring-offset-1 ${
                  h.status === 'present'
                    ? 'bg-green-100 text-green-700 hover:ring-green-300'
                    : 'bg-red-100 text-red-700 hover:ring-red-300'
                }`}
                title="Open student profile"
              >
                <UserIcon size={11} className="opacity-60" />
                {h.student_name}: {h.status === 'present' ? 'P' : 'A'}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDeleteMark(h.id)}
                    className="ml-0.5 text-current/60 hover:text-red-600"
                    title="Delete this attendance record (Admin only)"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
