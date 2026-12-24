import { useState, useEffect } from 'react';
import {
  X, Copy, Share2, Send, Mail, MessageCircle, CheckCircle2, AlertCircle, ExternalLink,
} from 'lucide-react';
import { type Receipt, formatCurrency, formatDate } from '@/types/receipt';

interface Props {
  receipt: Receipt;
  onClose: () => void;
}

type Target = 'whatsapp' | 'sms' | 'email' | 'copy' | null;

export default function ShareSheet({ receipt, onClose }: Props) {
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const summary = [
    `Fee Receipt #${receipt.bill_no}`,
    `Shiksha Sagar Academy`,
    ``,
    `Student: ${receipt.student_name} (${receipt.standard})`,
    `Date: ${formatDate(receipt.bill_date)}`,
    `Months Paid: ${receipt.months || '-'}`,
    `Amount Received: ${formatCurrency(receipt.amount_paid || 0)}`,
    `Remaining Dues: ${formatCurrency(receipt.remaining_dues || 0)}`,
    receipt.due_months ? `Pending Months: ${receipt.due_months}` : '',
    ``,
    `Thank you!`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleNativeShare = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Fee Receipt #${receipt.bill_no}`, text: summary });
        setStatus({ kind: 'ok', text: 'Receipt shared successfully.' });
      } catch {
        /* user dismissed the share sheet — nothing to report */
      }
    } else {
      handleCopy();
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      setStatus({ kind: 'ok', text: 'Receipt details copied to clipboard. Paste anywhere to share.' });
    } catch {
      setStatus({ kind: 'error', text: 'Could not copy. Please share manually.' });
    }
  };

  const openExternal = (url: string, note: string) => {
    window.open(url, '_blank');
    void navigator.clipboard.writeText(summary).catch(() => {});
    setStatus({ kind: 'ok', text: note });
  };

  const targets: { key: Target; icon: React.ReactNode; label: string; onClick: () => void }[] = [
    {
      key: 'whatsapp',
      icon: <MessageCircle size={20} />,
      label: 'WhatsApp',
      onClick: () =>
        openExternal(
          `https://wa.me/?text=${encodeURIComponent(summary)}`,
          'WhatsApp opened with the receipt details ready to send.'
        ),
    },
    {
      key: 'sms',
      icon: <Send size={20} />,
      label: 'SMS',
      onClick: () =>
        openExternal(
          `sms:?&body=${encodeURIComponent(summary)}`,
          'Messaging app opened with the receipt details ready to send.'
        ),
    },
    {
      key: 'email',
      icon: <Mail size={20} />,
      label: 'Email',
      onClick: () =>
        openExternal(
          `mailto:?subject=${encodeURIComponent(`Fee Receipt #${receipt.bill_no}`)}&body=${encodeURIComponent(summary)}`,
          'Email app opened with the receipt details ready to send.'
        ),
    },
    {
      key: 'copy',
      icon: <Copy size={20} />,
      label: 'Copy',
      onClick: handleCopy,
    },
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 px-0 sm:px-4">
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Share Receipt</h3>
          <button
            onClick={onClose}
            className="flex items-center justify-center bg-gray-100 hover:bg-gray-200 text-gray-600 p-1.5 rounded-lg transition"
          >
            <X size={15} />
          </button>
        </div>

        <button
          onClick={handleNativeShare}
          className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-semibold px-5 py-3 rounded-xl text-sm transition"
        >
          <Share2 size={17} /> Share Receipt Details
        </button>

        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
            Or share via
          </p>
          <div className="grid grid-cols-4 gap-2">
            {targets.map((t) => (
              <button
                key={t.key}
                onClick={t.onClick}
                className="flex flex-col items-center gap-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 px-2 py-3 transition"
              >
                {t.icon}
                <span className="text-[10px] font-semibold leading-tight text-center">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-lg bg-gray-50 border border-gray-200 px-3 py-2.5 text-xs text-gray-500">
          <ExternalLink size={14} className="mt-0.5 shrink-0" />
          <span>
            To send the printed receipt as an image, use <strong>Print Receipt</strong> and choose
            "Save as PDF" in the print dialog.
          </span>
        </div>

        {status && (
          <div
            className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs ${
              status.kind === 'ok'
                ? 'bg-green-50 text-green-700 border border-green-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {status.kind === 'ok' ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : (
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
            )}
            {status.text}
          </div>
        )}
      </div>
    </div>
  );
}
