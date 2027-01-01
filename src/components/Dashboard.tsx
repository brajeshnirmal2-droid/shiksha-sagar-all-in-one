import { useState, useMemo, useCallback } from 'react';
import {
  Search, Trash2, Eye, TrendingUp, Calendar, Wallet,
  CreditCard, IndianRupee, Receipt as ReceiptIcon, AlertCircle, Pencil, Users, Share2, AlertTriangle, CheckCircle2, X, Printer, Sparkles,
} from 'lucide-react';
import { type Receipt, type Role, formatCurrency, formatDate, STANDARDS } from '@/types/receipt';
import { supabase } from '@/lib/supabase';
import { computeStudents, duesOf, receiptMessage, duesReminderMessage, whatsappUrl, isTaggedNewAdmission } from '@/lib/students';
import ReceiptPreview from './ReceiptPreview';

interface Props {
  receipts: Receipt[];
  role: Role;
  onDeleted: () => void;
  onEdit: (receipt: Receipt) => void;
  onOpenProfile: (name: string, standard: string, guardianName: string) => void;
}

type DuesFilter = 'all' | 'pending';

export default function Dashboard({ receipts, role, onDeleted, onEdit, onOpenProfile }: Props) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [duesFilter, setDuesFilter] = useState<DuesFilter>('all');
  const [viewing, setViewing] = useState<Receipt | null>(null);
  const [viewAction, setViewAction] = useState<'print' | 'share' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const isAdmin = role === 'admin';

  const todayStr = new Date().toISOString().slice(0, 10);

  const stats = useMemo(() => {
    const todayReceipts = receipts.filter((r) => r.bill_date === todayStr);
    const todayTotal = todayReceipts.reduce((s, r) => s + (r.amount_paid || 0), 0);
    const todayCash = todayReceipts.filter((r) => r.payment_mode === 'cash').reduce((s, r) => s + (r.amount_paid || 0), 0);
    const todayOnline = todayReceipts.filter((r) => r.payment_mode === 'online').reduce((s, r) => s + (r.amount_paid || 0), 0);

    const monthlyMap = new Map<string, { total: number; cash: number; online: number; count: number; label: string }>();
    receipts.forEach((r) => {
      const monthKey = r.bill_date.slice(0, 7);
      const label = new Date(r.bill_date + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
      const existing = monthlyMap.get(monthKey) || { total: 0, cash: 0, online: 0, count: 0, label };
      existing.total += r.amount_paid || 0;
      if (r.payment_mode === 'cash') existing.cash += r.amount_paid || 0;
      else existing.online += r.amount_paid || 0;
      existing.count += 1;
      monthlyMap.set(monthKey, existing);
    });

    // Sort by the YYYY-MM key (never by a parsed display label, which can be
    // an Invalid Date) and render the pre-computed label.
    const monthly = Array.from(monthlyMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]));

    const grandTotal = receipts.reduce((s, r) => s + (r.amount_paid || 0), 0);
    const totalPending = computeStudents(receipts)
      .filter((s) => s.pendingDues > 0)
      .reduce((s, st) => s + st.pendingDues, 0);

    const newAdm = receipts.filter((r) => isTaggedNewAdmission(r.months));
    const newAdmTotal = newAdm.reduce((s, r) => s + (r.amount_paid || 0), 0);
    const newAdmCash = newAdm
      .filter((r) => r.payment_mode === 'cash')
      .reduce((s, r) => s + (r.amount_paid || 0), 0);
    const newAdmOnline = newAdm
      .filter((r) => r.payment_mode === 'online')
      .reduce((s, r) => s + (r.amount_paid || 0), 0);

    return { todayTotal, todayCash, todayOnline, todayCount: todayReceipts.length, monthly, grandTotal, totalPending,
      newAdmCount: newAdm.length, newAdmTotal, newAdmCash, newAdmOnline };
  }, [receipts, todayStr]);

  const students = useMemo(() => computeStudents(receipts), [receipts]);
  const studentsWithDues = useMemo(() => students.filter((s) => s.pendingDues > 0), [students]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return receipts.filter((r) => {
      if (classFilter !== 'all' && r.standard !== classFilter) return false;
      if (duesFilter === 'pending' && duesOf(r) <= 0) return false;
      if (!q) return true;
      return (
        r.bill_no.toLowerCase().includes(q) ||
        r.student_name.toLowerCase().includes(q) ||
        r.guardian_name.toLowerCase().includes(q) ||
        r.standard.toLowerCase().includes(q) ||
        r.months.toLowerCase().includes(q) ||
        r.due_months.toLowerCase().includes(q)
      );
    });
  }, [receipts, search, classFilter, duesFilter]);

  const filteredStudents = useMemo(() => {
    const q = search.toLowerCase().trim();
    return students.filter((s) => {
      if (classFilter !== 'all' && s.standard !== classFilter) return false;
      if (duesFilter === 'pending' && s.pendingDues <= 0) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q) ||
        s.standard.toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter, duesFilter]);

  const sortedFiltered = useMemo(
    () => [...filtered].sort((a, b) => new Date(b.bill_date).getTime() - new Date(a.bill_date).getTime()),
    [filtered]
  );

  const handleDelete = useCallback(async (id: string) => {
    setDeleteError('');
    const { error } = await supabase.from('receipts').delete().eq('id', id);
    if (error) {
      setDeleteError(error.message);
      return;
    }
    setConfirmDelete(null);
    onDeleted();
  }, [onDeleted]);

  const hasFilters = search.trim() !== '' || classFilter !== 'all' || duesFilter !== 'all';

  if (receipts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertCircle size={48} className="text-gray-300 mb-4" />
        <h3 className="text-lg font-semibold text-gray-500">No receipts yet</h3>
        <p className="text-sm text-gray-400 mt-1">Generate your first fee receipt to see analytics here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {deleteError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
          {deleteError}
        </div>
      )}

      {/* Today's Collection */}
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Calendar size={15} /> Today's Collection
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-gradient-to-br from-red-600 to-red-700 text-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs opacity-80 uppercase font-medium">Total Today</span>
              <IndianRupee size={16} className="opacity-60" />
            </div>
            <p className="text-2xl font-bold">{formatCurrency(stats.todayTotal)}</p>
            <p className="text-xs opacity-70 mt-1">{stats.todayCount} receipt{stats.todayCount !== 1 ? 's' : ''}</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">Cash (Offline)</span>
              <Wallet size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.todayCash)}</p>
            <p className="text-xs text-gray-400 mt-1">Offline collection</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">Online</span>
              <CreditCard size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.todayOnline)}</p>
            <p className="text-xs text-gray-400 mt-1">Online collection</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-amber-600 uppercase font-medium">Pending Dues</span>
              <AlertTriangle size={16} className="text-amber-400" />
            </div>
            <p className="text-2xl font-bold text-amber-800">{formatCurrency(stats.totalPending)}</p>
            <p className="text-xs text-amber-600 mt-1">{studentsWithDues.length} student{studentsWithDues.length !== 1 ? 's' : ''} with dues</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">All-Time</span>
              <TrendingUp size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.grandTotal)}</p>
            <p className="text-xs text-gray-400 mt-1">{receipts.length} total receipts</p>
          </div>
        </div>
      </div>

      {/* New Admission Summary */}
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Sparkles size={15} /> New Admissions
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-gradient-to-br from-purple-600 to-purple-700 text-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs opacity-80 uppercase font-medium">Total Admissions</span>
              <Sparkles size={16} className="opacity-60" />
            </div>
            <p className="text-2xl font-bold">{stats.newAdmCount}</p>
            <p className="text-xs opacity-70 mt-1">tagged receipts</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">Admission Collection</span>
              <IndianRupee size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.newAdmTotal)}</p>
            <p className="text-xs text-gray-400 mt-1">All modes</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">Admission Cash</span>
              <Wallet size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.newAdmCash)}</p>
            <p className="text-xs text-gray-400 mt-1">Offline</p>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-gray-500 uppercase font-medium">Admission Online</span>
              <CreditCard size={16} className="text-gray-300" />
            </div>
            <p className="text-2xl font-bold text-gray-800">{formatCurrency(stats.newAdmOnline)}</p>
            <p className="text-xs text-gray-400 mt-1">Online</p>
          </div>
        </div>
      </div>

      {/* Monthly Breakdown */}
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <TrendingUp size={15} /> Monthly Collection
        </h2>
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Month</th>
                  <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 hidden sm:table-cell">Receipts</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Cash (Offline)</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Online</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {stats.monthly.map(([monthKey, data]) => (
                  <tr key={monthKey} className="hover:bg-gray-50/50 transition">
                    <td className="px-4 py-3 text-sm font-medium text-gray-700 whitespace-nowrap">{data.label}</td>
                    <td className="px-4 py-3 text-sm text-gray-500 text-center hidden sm:table-cell">{data.count}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 text-right whitespace-nowrap">{formatCurrency(data.cash)}</td>
                    <td className="px-4 py-3 text-sm text-gray-600 text-right whitespace-nowrap">{formatCurrency(data.online)}</td>
                    <td className="px-4 py-3 text-sm font-bold text-red-700 text-right whitespace-nowrap">{formatCurrency(data.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Students & Dues */}
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <Users size={15} /> Students & Dues
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredStudents.map((s) => (
            <div key={s.name} className="bg-white border border-gray-200 rounded-xl p-4 hover:shadow-md transition">
              <div className="flex items-start justify-between gap-2 mb-2">
                <button
                  onClick={() => onOpenProfile(s.name, s.standard, s.guardianName)}
                  className="text-left min-w-0 group"
                >
                  <span className="block text-sm font-semibold text-red-700 group-hover:text-red-800 group-hover:underline truncate">
                    {s.name}
                  </span>
                  <span className="block text-xs text-gray-400">Class {s.standard} | Guardian: {s.guardianName}</span>
                </button>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${s.pendingDues > 0 ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>
                  {s.pendingDues > 0 ? <AlertTriangle size={11} /> : <CheckCircle2 size={11} />}
                  {s.pendingDues > 0 ? 'Dues Pending' : 'Cleared / Paid'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="bg-gray-50 rounded-lg px-2.5 py-1.5">
                  <p className="text-[10px] text-gray-400 uppercase font-medium">Paid</p>
                  <p className="text-sm font-bold text-green-700">{formatCurrency(s.totalPaid)}</p>
                </div>
                <div className="bg-gray-50 rounded-lg px-2.5 py-1.5">
                  <p className="text-[10px] text-gray-400 uppercase font-medium">Dues</p>
                  <p className={`text-sm font-bold ${s.pendingDues > 0 ? 'text-amber-700' : 'text-green-600'}`}>{formatCurrency(s.pendingDues)}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => onOpenProfile(s.name, s.standard, s.guardianName)}
                  className="flex-1 flex items-center justify-center gap-1 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold px-2.5 py-2 rounded-lg transition"
                >
                  <Eye size={13} /> Profile
                </button>
                <a
                  href={whatsappUrl(duesReminderMessage(s))}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 flex items-center justify-center gap-1 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-2.5 py-2 rounded-lg transition"
                >
                  <Share2 size={13} /> WhatsApp
                </a>
              </div>
            </div>
          ))}
          {filteredStudents.length === 0 && (
            <div className="col-span-full text-center text-sm text-gray-400 py-8">
              No students match the current search/filters.
            </div>
          )}
        </div>
      </div>

      {/* Receipt History */}
      <div>
        <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <ReceiptIcon size={15} /> Receipt History
        </h2>

        {/* Search & Filters */}
        <div className="mb-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, bill no, class..."
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition appearance-none bg-white"
          >
            <option value="all">All Classes</option>
            {STANDARDS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={duesFilter}
            onChange={(e) => setDuesFilter(e.target.value as DuesFilter)}
            className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition appearance-none bg-white"
          >
            <option value="all">All Students</option>
            <option value="pending">Pending Dues Only</option>
          </select>
          {hasFilters && (
            <button
              onClick={() => {
                setSearch('');
                setClassFilter('all');
                setDuesFilter('all');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm text-gray-500 hover:bg-gray-50 transition"
            >
              <X size={14} /> Clear Filters
            </button>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Bill No</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Date</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Student</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 hidden md:table-cell">Class</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 hidden lg:table-cell">Paid Months</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 hidden lg:table-cell">Due Months</th>
                  <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 hidden md:table-cell">Mode</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Paid</th>
                  <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Dues</th>
                  <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 w-32">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sortedFiltered.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/50 transition">
                    <td className="px-4 py-3 text-sm font-medium text-gray-700">{r.bill_no}</td>
                    <td className="px-4 py-3 text-sm text-gray-500 whitespace-nowrap">{formatDate(r.bill_date)}</td>
                    <td className="px-4 py-3 text-sm max-w-[160px] truncate">
                      <button
                        onClick={() => onOpenProfile(r.student_name.trim(), r.standard, r.guardian_name)}
                        className="font-semibold text-red-700 hover:text-red-800 hover:underline text-left"
                        title={r.student_name}
                      >
                        {r.student_name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-500 hidden md:table-cell">{r.standard}</td>
                    <td className="px-4 py-3 text-sm text-gray-500 hidden lg:table-cell max-w-[120px] truncate" title={r.months}>{r.months}</td>
                    <td className="px-4 py-3 text-sm text-amber-600 hidden lg:table-cell max-w-[120px] truncate" title={r.due_months}>{r.due_months || '-'}</td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${r.payment_mode === 'cash' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                        {r.payment_mode === 'cash' ? <Wallet size={11} /> : <CreditCard size={11} />}
                        {r.payment_mode === 'cash' ? 'Cash' : 'Online'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-sm font-bold text-green-700 text-right whitespace-nowrap">{formatCurrency(r.amount_paid || 0)}</td>
                    <td className="px-4 py-3 text-sm font-semibold text-right whitespace-nowrap">
                      <span className={duesOf(r) > 0 ? 'text-amber-700' : 'text-green-600'}>{formatCurrency(duesOf(r))}</span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <a
                          href={whatsappUrl(receiptMessage(r))}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 text-green-600 hover:bg-green-50 rounded-lg transition"
                          title="Send WhatsApp receipt"
                        >
                          <Share2 size={15} />
                        </a>
                        <button
                          onClick={() => {
                            setViewAction('print');
                            setViewing(r);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          title="Print Receipt"
                        >
                          <Printer size={16} />
                        </button>
                        <button
                          onClick={() => {
                            setViewAction('share');
                            setViewing(r);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          title="Share Receipt"
                        >
                          <Share2 size={16} />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              onClick={() => onEdit(r)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="Edit (Admin only)"
                            >
                              <Pencil size={16} />
                            </button>
                            <button
                              onClick={() => setConfirmDelete(r.id)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="Delete (Admin only)"
                            >
                              <Trash2 size={16} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {sortedFiltered.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-gray-400">
                      No receipts found for the current search/filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* View Modal */}
      {viewing && (
        <ReceiptPreview
          receipt={viewing}
          initialAction={viewAction}
          onClose={() => {
            setViewing(null);
            setViewAction(null);
          }}
        />
      )}

      {/* Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="flex items-center justify-center w-10 h-10 bg-red-100 rounded-full">
                <Trash2 size={20} className="text-red-600" />
              </div>
              <h3 className="text-lg font-semibold text-gray-800">Delete Receipt?</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5">
              This action cannot be undone. The receipt will be permanently removed.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium px-4 py-2.5 rounded-lg text-sm transition"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(confirmDelete)}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-medium px-4 py-2.5 rounded-lg text-sm transition"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
