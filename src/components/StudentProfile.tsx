import { useEffect, useMemo, useState } from 'react';
import {
  X, User, GraduationCap, Share2, AlertTriangle, CheckCircle2, Wallet, CreditCard, Receipt as ReceiptIcon, Eye,
} from 'lucide-react';
import { type Receipt, formatCurrency, formatDate } from '@/types/receipt';
import { duesOf, duesReminderMessage, whatsappUrl, type StudentSummary } from '@/lib/students';
import ReceiptPreview from './ReceiptPreview';

interface Props {
  student: StudentSummary;
  onClose: () => void;
}

export default function StudentProfile({ student, onClose }: Props) {
  const [viewing, setViewing] = useState<Receipt | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !viewing) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = '';
    };
  }, [onClose, viewing]);

  const receipts = useMemo(
    () =>
      [...student.receipts].sort(
        (a, b) => new Date(b.bill_date).getTime() - new Date(a.bill_date).getTime()
      ),
    [student]
  );

  const cleared = student.pendingDues <= 0;

  const sendReminder = () => {
    window.open(whatsappUrl(duesReminderMessage(student)), '_blank');
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-0 sm:px-4 py-0 sm:py-8">
        <div className="bg-white shadow-2xl w-full max-w-3xl sm:rounded-2xl min-h-screen sm:min-h-0">
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between bg-white border-b border-gray-200 px-4 py-3 sm:rounded-t-2xl">
            <h3 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
              <User size={16} className="text-red-600" /> Student Profile
            </h3>
            <button
              onClick={onClose}
              className="flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-600 p-2 rounded-lg transition"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {/* Identity */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center justify-center w-12 h-12 bg-red-50 rounded-xl shrink-0">
                <User size={24} className="text-red-600" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-gray-800 truncate">{student.name}</h2>
                <p className="text-sm text-gray-500 flex items-center gap-1.5 flex-wrap">
                  <GraduationCap size={14} /> Class {student.standard}
                  <span className="text-gray-300">|</span>
                  Guardian: {student.guardianName}
                </p>
              </div>
            </div>

            {/* Summary cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                <p className="text-xs text-green-700 uppercase font-medium mb-1">Total Fees Paid</p>
                <p className="text-xl font-bold text-green-800">{formatCurrency(student.totalPaid)}</p>
                <p className="text-xs text-green-600 mt-1">{student.receiptCount} receipt{student.receiptCount !== 1 ? 's' : ''}</p>
              </div>
              <div className={`${cleared ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-300'} border rounded-xl p-4`}>
                <p className="text-xs text-amber-700 uppercase font-medium mb-1">Pending Dues</p>
                <p className="text-xl font-bold text-amber-800">{formatCurrency(student.pendingDues)}</p>
                <p className="text-xs mt-1 flex items-center gap-1 font-medium">
                  {cleared ? (
                    <><CheckCircle2 size={13} className="text-green-600" /><span className="text-green-700">Cleared / Paid</span></>
                  ) : (
                    <><AlertTriangle size={13} className="text-amber-600" /><span className="text-amber-700">Pending</span></>
                  )}
                </p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <p className="text-xs text-gray-500 uppercase font-medium mb-1">Cash (Offline)</p>
                <p className="text-xl font-bold text-gray-800">{formatCurrency(student.cashPaid)}</p>
                <p className="text-xs text-gray-400 mt-1 flex items-center gap-1"><Wallet size={12} /> Collection</p>
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <p className="text-xs text-gray-500 uppercase font-medium mb-1">Online</p>
                <p className="text-xl font-bold text-gray-800">{formatCurrency(student.onlinePaid)}</p>
                <p className="text-xs text-gray-400 mt-1 flex items-center gap-1"><CreditCard size={12} /> Collection</p>
              </div>
            </div>

            {/* Dues status banner */}
            <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl px-4 py-3 border ${cleared ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
              <div className="flex items-center gap-2 text-sm">
                {cleared ? (
                  <><CheckCircle2 size={18} className="text-green-600" /><span className="font-semibold text-green-800">All dues cleared — status: Cleared / Paid</span></>
                ) : (
                  <><AlertTriangle size={18} className="text-amber-600 shrink-0" /><span className="font-semibold text-amber-800">Pending Dues: {formatCurrency(student.pendingDues)}{student.dueMonths ? ` (for ${student.dueMonths})` : ''}</span></>
                )}
              </div>
              <button
                onClick={sendReminder}
                className="flex items-center justify-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold px-3 py-2 rounded-lg transition whitespace-nowrap"
              >
                <Share2 size={13} /> Send WhatsApp Reminder
              </button>
            </div>

            {/* Receipt history */}
            <div>
              <h4 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                <ReceiptIcon size={15} /> Payment History (date-wise)
              </h4>
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px]">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200">
                        <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Date</th>
                        <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Bill No</th>
                        <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5 hidden sm:table-cell">Months</th>
                        <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5 hidden sm:table-cell">Mode</th>
                        <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Paid</th>
                        <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5">Dues</th>
                        <th className="text-center text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2.5 w-16">View</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {receipts.map((r) => (
                        <tr key={r.id} className="hover:bg-gray-50/50 transition">
                          <td className="px-3 py-2.5 text-sm text-gray-600 whitespace-nowrap">{formatDate(r.bill_date)}</td>
                          <td className="px-3 py-2.5 text-sm font-medium text-gray-700">{r.bill_no}</td>
                          <td className="px-3 py-2.5 text-sm text-gray-500 hidden sm:table-cell max-w-[140px] truncate" title={r.months}>{r.months}</td>
                          <td className="px-3 py-2.5 hidden sm:table-cell">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${r.payment_mode === 'cash' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                              {r.payment_mode === 'cash' ? <Wallet size={11} /> : <CreditCard size={11} />}
                              {r.payment_mode === 'cash' ? 'Cash' : 'Online'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-sm font-bold text-green-700 text-right">{formatCurrency(r.amount_paid || 0)}</td>
                          <td className="px-3 py-2.5 text-sm font-semibold text-right">
                            <span className={duesOf(r) > 0 ? 'text-amber-700' : 'text-green-600'}>{formatCurrency(duesOf(r))}</span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              onClick={() => setViewing(r)}
                              className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                              title="View receipt"
                            >
                              <Eye size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {viewing && <ReceiptPreview receipt={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
