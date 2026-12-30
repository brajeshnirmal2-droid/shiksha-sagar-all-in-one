import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, User, GraduationCap, Share2, AlertTriangle, CheckCircle2, Wallet,
  CreditCard, Receipt as ReceiptIcon, CalendarCheck2, IndianRupee, Loader2, Phone, CalendarDays,
} from 'lucide-react';
import { type Receipt, formatCurrency, formatDate, MONTHS } from '@/types/receipt';
import { duesOf, duesReminderMessage, type StudentSummary } from '@/lib/students';
import {
  type StudentAttendance, fetchStudentAttendance, fetchStudents, attendanceStats, whatsappUrl as attWhatsappUrl,
} from '@/lib/attendance';
import ReceiptPreview from './ReceiptPreview';

interface Props {
  student: StudentSummary;
  onBack: () => void;
}

const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthSet(monthsStr: string): Set<string> {
  const set = new Set<string>();
  for (const raw of (monthsStr || '').split(/[,+/|]|\s{2,}/)) {
    const token = raw.trim().toLowerCase().slice(0, 3);
    if (MONTH_KEYS.includes(token)) set.add(token);
  }
  return set;
}

function Donut({ percent }: { percent: number }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, percent)) / 100) * c;
  const color = percent >= 75 ? '#16a34a' : percent >= 50 ? '#d97706' : '#dc2626';
  return (
    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0">
      <circle cx="70" cy="70" r={r} fill="none" stroke="#f3f4f6" strokeWidth="16" />
      <circle
        cx="70" cy="70" r={r} fill="none" stroke={color} strokeWidth="16"
        strokeLinecap="round" strokeDasharray={`${filled} ${c - filled}`}
        transform="rotate(-90 70 70)"
        style={{ transition: 'stroke-dasharray 0.8s ease' }}
      />
      <text x="70" y="66" textAnchor="middle" className="fill-gray-800" style={{ fontSize: 22, fontWeight: 700 }}>
        {percent}%
      </text>
      <text x="70" y="86" textAnchor="middle" className="fill-gray-400" style={{ fontSize: 10 }}>
        Attendance
      </text>
    </svg>
  );
}

function FeeBar({ paid, dues }: { paid: number; dues: number }) {
  const total = paid + dues;
  const paidPct = total === 0 ? 0 : (paid / total) * 100;
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-medium mb-2">
        <span className="text-green-700">Paid: {formatCurrency(paid)}</span>
        <span className="text-amber-700">Dues: {formatCurrency(dues)}</span>
      </div>
      <div className="h-5 w-full rounded-full bg-amber-200 overflow-hidden flex" title={`Paid ${paidPct.toFixed(1)}%`}>
        <div
          className="h-full bg-green-500 rounded-full transition-all duration-700"
          style={{ width: `${paidPct}%` }}
        />
      </div>
      <p className="text-xs text-gray-400 mt-1.5 text-center">
        {total === 0 ? 'No fee recorded yet' : `${paidPct.toFixed(1)}% of ${formatCurrency(total)} collected`}
      </p>
    </div>
  );
}

export default function StudentProfile({ student, onBack }: Props) {
  const [viewing, setViewing] = useState<Receipt | null>(null);
  const [attLog, setAttLog] = useState<StudentAttendance[] | null>(null);
  const [guardianMobile, setGuardianMobile] = useState('');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [log, roster] = await Promise.all([
          fetchByStudent(student.name),
          fetchStudents(),
        ]);
        setAttLog(log);
        const record = roster.find(
          (s) => s.name.trim().toLowerCase() === student.name.trim().toLowerCase()
        );
        setGuardianMobile(record?.guardian_mobile || '');
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : 'Failed to load profile data.');
      }
    })();
  }, [student.name]);

  const receipts = useMemo(
    () =>
      [...student.receipts].sort(
        (a, b) => new Date(b.bill_date).getTime() - new Date(a.bill_date).getTime()
      ),
    [student]
  );

  const stats = useMemo(() => attendanceStats(attLog || []), [attLog]);

  const paidMonths = useMemo(() => monthSet(student.receipts.map((r) => r.months).join(', ')), [student.receipts]);
  const dueMonthsSet = useMemo(() => monthSet(student.dueMonths), [student.dueMonths]);

  const cleared = student.pendingDues <= 0;

  return (
    <div className="min-h-screen w-full overflow-y-auto bg-gray-50">
      {/* Top bar with Back */}
      <div className="sticky top-0 z-20 bg-red-700 text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 bg-white/15 hover:bg-white/25 rounded-lg px-3 py-2 text-sm font-medium transition"
          >
            <ArrowLeft size={16} /> Back
          </button>
          <p className="text-sm font-semibold uppercase tracking-wide">Student Profile</p>
          <div className="w-[76px]" />
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {loadError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">{loadError}</div>
        )}

        {/* Header card */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex items-center justify-center w-14 h-14 bg-red-50 rounded-2xl shrink-0">
              <User size={28} className="text-red-600" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-gray-800 truncate">{student.name}</h2>
              <p className="text-sm text-gray-500 flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                <span className="inline-flex items-center gap-1"><GraduationCap size={14} /> Class {student.standard}</span>
                <span className="text-gray-300">|</span>
                <span>Guardian: {student.guardianName || '—'}</span>
                {guardianMobile && (
                  <>
                    <span className="text-gray-300">|</span>
                    <span className="inline-flex items-center gap-1"><Phone size={12} /> {guardianMobile}</span>
                  </>
                )}
              </p>
            </div>
            <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap self-start sm:self-center ${
              cleared ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
            }`}>
              {cleared ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              {cleared ? 'Fees Cleared' : 'Dues Pending'}
            </span>
          </div>
        </div>

        {/* Attendance chart */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
            <CalendarCheck2 size={15} /> Attendance Overview
          </h3>
          {attLog === null ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 size={24} className="text-red-500 animate-spin" />
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <Donut percent={stats.percent} />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 flex-1 w-full">
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                  <p className="text-xs text-gray-400 uppercase font-medium">Working Days</p>
                  <p className="text-2xl font-bold text-gray-800">{stats.totalDays}</p>
                </div>
                <div className="bg-green-50 border border-green-200 rounded-xl p-3 text-center">
                  <p className="text-xs text-green-600 uppercase font-medium">Present</p>
                  <p className="text-2xl font-bold text-green-700">{stats.present}</p>
                </div>
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
                  <p className="text-xs text-red-500 uppercase font-medium">Absent</p>
                  <p className="text-2xl font-bold text-red-700">{stats.absent}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Fee progress + month grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
              <IndianRupee size={15} /> Fee Progress
            </h3>
            <FeeBar paid={student.totalPaid} dues={student.pendingDues} />
            <div className="grid grid-cols-3 gap-2 mt-4 text-center">
              <div className="bg-green-50 rounded-lg p-2">
                <p className="text-[10px] text-green-600 uppercase font-medium">Total Paid</p>
                <p className="text-sm font-bold text-green-700">{formatCurrency(student.totalPaid)}</p>
              </div>
              <div className="bg-amber-50 rounded-lg p-2">
                <p className="text-[10px] text-amber-600 uppercase font-medium">Dues</p>
                <p className="text-sm font-bold text-amber-700">{formatCurrency(student.pendingDues)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-2">
                <p className="text-[10px] text-gray-400 uppercase font-medium">Receipts</p>
                <p className="text-sm font-bold text-gray-700">{student.receiptCount}</p>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
            <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
              <CalendarDays size={15} /> Month-Wise Fee Status
            </h3>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
              {MONTHS.map((m) => {
                const key = m.toLowerCase();
                const paid = paidMonths.has(key);
                const due = dueMonthsSet.has(key);
                const cls = paid
                  ? 'bg-green-500 text-white border-green-500'
                  : due
                    ? 'bg-red-100 text-red-700 border-red-300'
                    : 'bg-gray-50 text-gray-400 border-gray-200';
                return (
                  <div
                    key={m}
                    className={`rounded-lg border py-2.5 text-center text-xs font-bold transition ${cls}`}
                    title={paid ? 'Fee Paid' : due ? 'Fee Pending' : 'No record'}
                  >
                    {m}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-3 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-500 inline-block" /> Paid</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-200 border border-red-300 inline-block" /> Pending</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-gray-100 border border-gray-200 inline-block" /> No record</span>
            </div>
          </div>
        </div>

        {/* Payment history */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
            <ReceiptIcon size={15} /> Bill-by-Bill Payment History
          </h3>
          {receipts.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">No fee receipts recorded for this student yet.</p>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px]">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Bill No</th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Date</th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Paid Months</th>
                      <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Mode</th>
                      <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Amount Paid</th>
                      <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Dues</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {receipts.map((r) => (
                      <tr key={r.id} className="hover:bg-gray-50/50 transition">
                        <td className="px-3 py-2.5 text-sm font-semibold text-gray-700">{r.bill_no}</td>
                        <td className="px-3 py-2.5 text-sm text-gray-600 whitespace-nowrap">{formatDate(r.bill_date)}</td>
                        <td className="px-3 py-2.5 text-sm text-gray-500 max-w-[160px] truncate" title={r.months}>{r.months || '—'}</td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${r.payment_mode === 'cash' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                            {r.payment_mode === 'cash' ? <Wallet size={11} /> : <CreditCard size={11} />}
                            {r.payment_mode === 'cash' ? 'Cash' : 'Online'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-sm font-bold text-green-700 text-right">{formatCurrency(r.amount_paid || 0)}</td>
                        <td className="px-3 py-2.5 text-sm font-semibold text-right">
                          <span className={duesOf(r) > 0 ? 'text-amber-700' : 'text-green-600'}>{formatCurrency(duesOf(r))}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Attendance log */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-6">
          <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-4 flex items-center gap-2">
            <CalendarCheck2 size={15} /> Date-Wise Attendance Log
          </h3>
          {attLog === null ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 size={20} className="text-red-500 animate-spin" />
            </div>
          ) : stats.log.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">No attendance marked yet for this student.</p>
          ) : (
            <div className="border border-gray-200 rounded-xl divide-y divide-gray-100 max-h-80 overflow-y-auto">
              {stats.log.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-4 py-2.5 text-sm gap-2">
                  <span className="text-gray-600 flex items-center gap-2 shrink-0">
                    <CalendarDays size={13} className="text-gray-300" /> {formatDate(a.att_date)}
                  </span>
                  <span className="text-xs text-gray-400 hidden sm:flex items-center gap-1.5 min-w-0">
                    <span className="truncate">Teacher: {a.teacher_name || '—'}</span>
                    {a.in_time && <span className="text-green-600 font-medium whitespace-nowrap">In: {a.in_time}</span>}
                    {a.out_time && <span className="text-blue-600 font-medium whitespace-nowrap">Out: {a.out_time}</span>}
                  </span>
                  <span className="flex items-center gap-1.5 sm:hidden shrink-0">
                    {a.in_time && <span className="text-[10px] text-green-600 font-medium">In {a.in_time}</span>}
                    {a.out_time && <span className="text-[10px] text-blue-600 font-medium">Out {a.out_time}</span>}
                  </span>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                    a.status === 'present' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                  }`}>
                    {a.status === 'present' ? 'Present' : 'Absent'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* WhatsApp reminder */}
        <div className="flex flex-col sm:flex-row gap-2 pb-6">
          <a
            href={attWhatsappUrl(duesReminderMessage(student), guardianMobile)}
            target="_blank"
            rel="noreferrer"
            className="flex-1 flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white text-sm font-semibold px-4 py-3 rounded-xl transition"
          >
            <Share2 size={15} /> WhatsApp Fee Reminder to Guardian
          </a>
          <a
            href={attWhatsappUrl(
              `नमस्ते, आपके बच्चे ${student.name} (Class ${student.standard}) की Shiksha Sagar Academy में उपस्थिति अब ऐप में देखी जा सकती है। कुल उपस्थिति: ${stats.percent}% (${stats.present}/${stats.totalDays} दिन)।`,
              guardianMobile
            )}
            target="_blank"
            rel="noreferrer"
            className="flex-1 flex items-center justify-center gap-2 bg-green-50 hover:bg-green-100 border border-green-300 text-green-700 text-sm font-semibold px-4 py-3 rounded-xl transition"
          >
            <CalendarCheck2 size={15} /> Share Attendance Summary
          </a>
        </div>
      </main>

      {viewing && <ReceiptPreview receipt={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

// Loads every attendance row whose student_name matches (any date).
async function fetchByStudent(name: string): Promise<StudentAttendance[]> {
  const rows = await fetchStudentAttendance();
  const key = name.trim().toLowerCase();
  return rows.filter((r) => r.student_name.trim().toLowerCase() === key);
}
