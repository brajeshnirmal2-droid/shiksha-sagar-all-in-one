import { useRef, useEffect, useState, lazy, Suspense } from 'react';
import { X, Printer, Share2 } from 'lucide-react';
import {
  type Receipt, PARTICULAR_FIELDS, formatCurrency, formatDate,
} from '@/types/receipt';

const ShareSheet = lazy(() => import('./ShareSheet'));

interface Props {
  receipt: Receipt;
  onClose: () => void;
  initialAction?: 'print' | 'share' | null;
}

export default function ReceiptPreview({ receipt, onClose, initialAction }: Props) {
  const printRef = useRef<HTMLDivElement>(null);
  const [showShare, setShowShare] = useState(initialAction === 'share');

  useEffect(() => {
    if (initialAction === 'print') {
      const t = setTimeout(() => window.print(), 350);
      return () => clearTimeout(t);
    }
  }, [initialAction]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const handlePrint = () => {
    window.print();
  };

  const handleShare = () => {
    setShowShare(true);
  };

  const activeParticulars = PARTICULAR_FIELDS.filter(
    (f) => (receipt[f.key] as number) > 0
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 print:bg-white print:static print:overflow-visible print:p-0 print:bg-none">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-white border-b border-gray-200 px-4 py-3 w-full max-w-2xl print:hidden">
        <h3 className="text-sm font-semibold text-gray-700">Receipt Preview</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-medium px-3 py-2 rounded-lg transition"
          >
            <Printer size={14} /> Print Receipt
          </button>
          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-medium px-3 py-2 rounded-lg transition"
          >
            <Share2 size={14} /> Share Receipt
          </button>
          <button
            onClick={onClose}
            className="flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-600 p-2 rounded-lg transition"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div
        ref={printRef}
        className="bg-white shadow-xl my-4 mx-auto w-full max-w-2xl print:shadow-none print:my-0 print:max-w-none"
      >
        <div className="border-2 border-red-700 print:border-red-800">
          {/* Header */}
          <div className="bg-red-700 text-white text-center py-4 print:bg-red-800">
            <h1 className="text-2xl font-bold tracking-wide uppercase">Shiksha Sagar Academy</h1>
            <p className="text-xs mt-1 opacity-90">An English Medium School (Class: Nur. to Vth)</p>
            <p className="text-xs opacity-90">Venue: Baharampur, East Champaran</p>
          </div>

          {/* Bill info bar */}
          <div className="flex border-b border-red-700 print:border-red-800">
            <div className="flex-1 px-4 py-2.5 border-r border-red-700 print:border-red-800">
              <span className="text-xs text-gray-500 uppercase font-medium">Bill No.</span>
              <p className="text-sm font-bold text-gray-800">{receipt.bill_no}</p>
            </div>
            <div className="flex-1 px-4 py-2.5">
              <span className="text-xs text-gray-500 uppercase font-medium">Date</span>
              <p className="text-sm font-bold text-gray-800">{formatDate(receipt.bill_date)}</p>
            </div>
          </div>

          {/* Student info */}
          <div className="px-4 py-3 space-y-1.5">
            <div className="flex gap-2 text-sm">
              <span className="font-semibold text-gray-700 min-w-[120px]">Student's Name:</span>
              <span className="text-gray-800 font-medium">{receipt.student_name}</span>
            </div>
            <div className="flex gap-2 text-sm">
              <span className="font-semibold text-gray-700 min-w-[120px]">Standard:</span>
              <span className="text-gray-800 font-medium">{receipt.standard}</span>
            </div>
            <div className="flex gap-2 text-sm">
              <span className="font-semibold text-gray-700 min-w-[120px]">Guardian's Name:</span>
              <span className="text-gray-800 font-medium">{receipt.guardian_name}</span>
            </div>
          </div>

          {/* ====== PAID BLOCK ====== */}
          <div className="border-t-2 border-green-600 print:border-green-800">
            <div className="bg-green-600 text-white text-center py-1.5 print:bg-green-800">
              <span className="text-xs font-bold uppercase tracking-wider">Payment Details</span>
            </div>

            {/* Particulars table */}
            <div className="px-4 pt-3 pb-1">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Particulars Total (Fee Structure)
              </p>
              <table className="w-full border border-gray-300">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="text-left text-xs font-semibold text-gray-600 px-3 py-2 border-b border-gray-300 w-10">#</th>
                    <th className="text-left text-xs font-semibold text-gray-600 px-3 py-2 border-b border-gray-300">Particulars</th>
                    <th className="text-right text-xs font-semibold text-gray-600 px-3 py-2 border-b border-gray-300 w-32">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeParticulars.map((field, i) => (
                    <tr key={field.key} className="border-b border-gray-200">
                      <td className="px-3 py-1.5 text-xs text-gray-500">{i + 1}</td>
                      <td className="px-3 py-1.5 text-sm text-gray-700">{field.label}</td>
                      <td className="px-3 py-1.5 text-sm text-right font-medium text-gray-800">
                        {receipt[field.key].toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                  {activeParticulars.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-3 text-center text-sm text-gray-400">
                        No particulars entered
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-green-600 text-white print:bg-green-800">
                    <td colSpan={2} className="px-3 py-2 text-right text-sm font-bold uppercase">
                      Total
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-bold">
                      {formatCurrency(receipt.total_amount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Paid summary */}
            <div className="px-4 py-3 space-y-2">
              <div className="flex justify-between items-center text-sm bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                <span className="font-semibold text-green-800">Fees Paid for Month(s)</span>
                <span className="font-bold text-green-800">{receipt.months}</span>
              </div>
              <div className="flex justify-between items-center text-sm bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                <span className="font-semibold text-green-800">Payment Mode</span>
                <span className="font-bold text-green-800">
                  {receipt.payment_mode === 'cash' ? 'Paid via Cash' : 'Paid via Online'}
                </span>
              </div>
              <div className="flex justify-between items-center bg-green-600 text-white print:bg-green-800 rounded-lg px-3 py-3">
                <span className="text-sm font-bold uppercase tracking-wide">Amount Received (Paid)</span>
                <span className="text-xl font-bold">{formatCurrency(receipt.amount_paid || 0)}</span>
              </div>
            </div>
          </div>

          {/* ====== DUES BLOCK ====== */}
          <div className="border-t-2 border-amber-500 print:border-amber-700">
            <div className="bg-amber-500 text-white text-center py-1.5 print:bg-amber-700">
              <span className="text-xs font-bold uppercase tracking-wider">Outstanding Dues</span>
            </div>
            <div className="px-4 py-3 space-y-2">
              <div className="flex justify-between items-center bg-amber-50 border border-amber-300 rounded-lg px-3 py-3">
                <span className="text-sm font-bold uppercase tracking-wide text-amber-800">Remaining Dues</span>
                <span className="text-xl font-bold text-amber-800">{formatCurrency(receipt.remaining_dues || 0)}</span>
              </div>
              <div className="flex justify-between items-center text-sm bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <span className="font-semibold text-amber-800">Pending Dues for Month(s)</span>
                <span className="font-bold text-amber-800">{receipt.due_months || 'None'}</span>
              </div>
            </div>
          </div>

          {/* Signature */}
          <div className="flex justify-between items-end px-4 pb-6 pt-3 border-t border-gray-200">
            <div className="text-xs text-gray-400">
              <p>Generated on {formatDate(new Date().toISOString())}</p>
            </div>
            <div className="text-center">
              {receipt.collector_signature && (
                <img
                  src={receipt.collector_signature}
                  alt="Collector signature"
                  className="h-12 mx-auto mb-1 object-contain"
                />
              )}
              <div className="h-4" />
              <div className="border-t border-gray-400 w-32 pt-1">
                <p className="text-xs text-gray-500">Authorised Signature</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showShare && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50">
              <span className="text-white text-sm">Preparing share options...</span>
            </div>
          }
        >
          <ShareSheet
            receipt={receipt}
            onClose={() => setShowShare(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
