import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Wallet, IndianRupee, Share2, User, CheckCheck, Loader2 } from 'lucide-react';
import { type Receipt, type Role, formatCurrency } from '@/types/receipt';
import { computeStudents, duesReminderMessage, whatsappUrl, type StudentSummary } from '@/lib/students';
import StudentProfile from './StudentProfile';

interface Props {
  receipts: Receipt[];
  role: Role;
  onCollectDues: (student: { name: string; standard: string; guardianName: string }) => void;
  onClearDues: (student: StudentSummary) => void;
  clearingName: string | null;
}

export default function PendingDuesList({ receipts, role, onCollectDues, onClearDues, clearingName }: Props) {
  const [search, setSearch] = useState('');
  const [profileName, setProfileName] = useState<string | null>(null);

  const studentsWithDues = useMemo(() => {
    const all = computeStudents(receipts).filter((s) => s.pendingDues > 0);
    const q = search.toLowerCase().trim();
    if (!q) return all;
    return all.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q) ||
        s.standard.toLowerCase().includes(q)
    );
  }, [receipts, search]);

  const totalPending = useMemo(
    () => studentsWithDues.reduce((sum, s) => sum + s.pendingDues, 0),
    [studentsWithDues]
  );

  const profileStudent = useMemo(() => {
    if (!profileName) return null;
    const all = computeStudents(receipts);
    return all.find((s) => s.name === profileName) || null;
  }, [profileName, receipts]);

  return (
    <div className="space-y-4">
      {/* Summary banner */}
      <div className="bg-gradient-to-br from-amber-500 to-amber-600 text-white rounded-xl p-4 shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 bg-white/20 rounded-lg">
            <AlertTriangle size={20} />
          </div>
          <div>
            <p className="text-xs uppercase font-medium opacity-80">Total Pending Dues</p>
            <p className="text-2xl font-bold">{formatCurrency(totalPending)}</p>
          </div>
        </div>
        <p className="text-xs opacity-80 text-right hidden sm:block">
          {studentsWithDues.length} student{studentsWithDues.length !== 1 ? 's' : ''} with<br />pending dues
        </p>
      </div>

      {/* Search */}
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by student, guardian, or class..."
        className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
      />

      {studentsWithDues.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-white border border-gray-200 rounded-xl">
          <CheckCircle2 size={44} className="text-green-500 mb-3" />
          <h3 className="text-base font-semibold text-gray-600">No Pending Dues</h3>
          <p className="text-sm text-gray-400 mt-1">
            {search ? 'No student matches your search.' : 'All students have cleared their dues.'}
          </p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Student Name</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Class</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Total Paid</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Pending Dues</th>
                  <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 w-44">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {studentsWithDues.map((s) => (
                  <tr key={s.name} className="hover:bg-gray-50/50 transition">
                    <td className="px-4 py-3 text-sm">
                      <button
                        onClick={() => setProfileName(s.name)}
                        className="font-semibold text-red-700 hover:text-red-800 hover:underline text-left flex items-center gap-1.5"
                      >
                        <User size={13} className="text-gray-300" /> {s.name}
                      </button>
                      <span className="block text-xs text-gray-400 sm:hidden">Guardian: {s.guardianName}</span>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500">{s.standard}</td>
                    <td className="px-4 py-3 text-sm font-semibold text-green-700 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5"><Wallet size={12} className="text-green-400" />{formatCurrency(s.totalPaid)}</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-sm font-bold text-red-600">
                        <IndianRupee size={13} /> {s.pendingDues.toLocaleString('en-IN')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => onCollectDues({ name: s.name, standard: s.standard, guardianName: s.guardianName })}
                          className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-3 py-2 rounded-lg transition whitespace-nowrap"
                        >
                          <IndianRupee size={13} /> Collect Dues
                        </button>
                        {role === 'admin' && (
                          <button
                            onClick={() => onClearDues(s)}
                            disabled={clearingName === s.name}
                            className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 disabled:bg-green-300 text-white text-xs font-semibold px-3 py-2 rounded-lg transition whitespace-nowrap"
                            title="Mark this student's dues as fully paid (Admin only)"
                          >
                            {clearingName === s.name ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <CheckCheck size={13} />
                            )}
                            Clear / Mark Paid
                          </button>
                        )}
                        <a
                          href={whatsappUrl(duesReminderMessage(s))}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 bg-green-50 hover:bg-green-100 text-green-600 rounded-lg transition"
                          title="Send WhatsApp reminder"
                        >
                          <Share2 size={14} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {profileStudent && (
        <StudentProfile student={profileStudent} onClose={() => setProfileName(null)} />
      )}
    </div>
  );
}
