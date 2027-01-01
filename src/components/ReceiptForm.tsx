import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Plus, Save, Eye, X, User, GraduationCap, CalendarDays,
  Wallet, CreditCard, Receipt as ReceiptIcon, IndianRupee, AlertTriangle, CheckCircle2,
  UserPlus, Sparkles,
} from 'lucide-react';
import {
  type ReceiptInput, type Receipt, PARTICULAR_FIELDS, STANDARDS, MONTHS,
  emptyReceiptInput, calculateTotal, formatCurrency, receiptInputToLive,
} from '@/types/receipt';
import { supabase } from '@/lib/supabase';
import {
  studentPendingBefore, NEW_ADMISSION_TAG, parseSiblings, composeStudentName,
  type SiblingEntry,
} from '@/lib/students';
import { upsertStudent, fetchStudents } from '@/lib/attendance';
import { saveSignature, loadSignature } from '@/lib/signatures';
import SignaturePad from './SignaturePad';
import ReceiptPreview from './ReceiptPreview';

interface Props {
  receipts: Receipt[];
  collectPrefill: { name: string; standard: string; guardianName: string } | null;
  onSaved: () => void;
  editingReceipt: Receipt | null;
  onClearEdit: () => void;
}

export default function ReceiptForm({ receipts, collectPrefill, onSaved, editingReceipt, onClearEdit }: Props) {
  const [form, setForm] = useState<ReceiptInput>(() => {
    if (editingReceipt) {
      const { id, created_at, ...rest } = editingReceipt;
      return rest;
    }
    return emptyReceiptInput();
  });
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [siblings, setSiblings] = useState<SiblingEntry[]>([]);

  const prevPending = useMemo(
    () => studentPendingBefore(receipts, form.student_name, editingReceipt?.id),
    [receipts, form.student_name, editingReceipt?.id]
  );

  useEffect(() => {
    if (editingReceipt) {
      const { id, created_at, ...rest } = editingReceipt;
      setForm(rest);
      setSiblings(parseSiblings(rest.student_name).slice(1));
      setSignature(loadSignature(editingReceipt.bill_no));
      return;
    }
    if (collectPrefill) {
      const fresh = emptyReceiptInput();
      setForm({
        ...fresh,
        student_name: collectPrefill.name,
        standard: collectPrefill.standard,
        guardian_name: collectPrefill.guardianName,
      });
      setSiblings([]);
      setSignature(null);
      return;
    }
    setForm(emptyReceiptInput());
    setSiblings([]);
    setSignature(null);
  }, [editingReceipt, collectPrefill]);

  // Sync the composed sibling list into the student_name text field that
  // actually reaches the database — no new columns required.
  useEffect(() => {
    const first = parseSiblings(form.student_name)[0];
    const leadName = siblings.length > 0 && first ? `${first.label} ${first.name}` : form.student_name;
    const composed = siblings.length > 0
      ? composeStudentName([
          { label: '(A)', name: first?.name || '', standard: form.standard },
          ...siblings.map((s) => ({ ...s, standard: s.standard || form.standard })),
        ])
      : leadName;
    if (composed !== form.student_name) {
      setForm((prev) => ({ ...prev, student_name: composed }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siblings]);

  const total = useMemo(() => calculateTotal(form), [form]);

  const updateField = useCallback(
    (key: keyof ReceiptInput, value: string | number) => {
      setForm((prev) => {
        const next = { ...prev, [key]: value };
        next.total_amount = calculateTotal(next);
        if (key !== 'remaining_dues') {
          next.remaining_dues = Math.max(0, next.total_amount - (next.amount_paid || 0));
        }
        return next;
      });
    },
    []
  );

  const updateAmountPaid = useCallback(
    (value: number) => {
      setForm((prev) => {
        const next = { ...prev, amount_paid: value };
        const billTotal = calculateTotal(next);
        next.remaining_dues = Math.max(0, billTotal - value);
        return next;
      });
    },
    []
  );

  const togglePaidMonth = (month: string) => {
    const current = form.months.split(',').map((m) => m.trim()).filter(Boolean);
    const exists = current.includes(month);
    const next = exists ? current.filter((m) => m !== month) : [...current, month];
    updateField('months', next.join(', '));
  };

  const toggleDueMonth = (month: string) => {
    const current = form.due_months.split(',').map((m) => m.trim()).filter(Boolean);
    const exists = current.includes(month);
    const next = exists ? current.filter((m) => m !== month) : [...current, month];
    updateField('due_months', next.join(', '));
  };

  const toggleNewAdmission = () => {
    const has = form.months.toUpperCase().includes(NEW_ADMISSION_TAG);
    const months = form.months
      .split(',')
      .map((m) => m.trim())
      .filter((m) => m && m.toUpperCase() !== NEW_ADMISSION_TAG);
    updateField('months', has ? months.join(', ') : [...months, NEW_ADMISSION_TAG].join(', '));
  };

  const addSibling = () => {
    const label = siblings.length === 0 ? '(B)' : siblings.length === 1 ? '(C)' : null;
    if (!label) return;
    setSiblings((prev) => [...prev, { label, name: '', standard: form.standard }]);
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');

    if (!form.bill_no.trim()) {
      setError('Bill No. is required');
      return;
    }
    if (!form.student_name.trim()) {
      setError('Student name is required');
      return;
    }
    if (!form.guardian_name.trim()) {
      setError('Guardian name is required');
      return;
    }
    if (!form.months.trim()) {
      setError('Please select at least one paid month');
      return;
    }

    setSaving(true);
    // The live table has no collector_signature column — keep the image on
    // this device (keyed by bill no) and send only verified columns.
    saveSignature(form.bill_no, signature);

    // Each sibling lands in their own class's Attendance roster immediately.
    try {
      const entries = parseSiblings(form.student_name);
      if (entries.length > 1 || entries.some((e) => e.standard)) {
        const existingRoster = await fetchStudents();
        for (const e of entries) {
          const standard = e.standard || form.standard;
          const dup = existingRoster.some(
            (s) =>
              s.name.trim().toLowerCase() === e.name.trim().toLowerCase() && s.standard === standard
          );
          if (!dup && e.name.trim() && standard) {
            await upsertStudent({
              id: '',
              name: e.name,
              standard,
              guardian_name: form.guardian_name,
              guardian_mobile: '',
            });
          }
        }
      } else if (form.student_name.trim() && form.standard) {
        const existingRoster = await fetchStudents();
        const dup = existingRoster.some(
          (s) =>
            s.name.trim().toLowerCase() === form.student_name.trim().toLowerCase() &&
            s.standard === form.standard
        );
        if (!dup) {
          await upsertStudent({
            id: '',
            name: form.student_name,
            standard: form.standard,
            guardian_name: form.guardian_name,
            guardian_mobile: '',
          });
        }
      }
    } catch {
      // roster auto-sync is best-effort; the receipt itself must still save
    }

    const payload = receiptInputToLive({ ...form, total_amount: total });

    if (editingReceipt) {
      const { error: updateError } = await supabase
        .from('receipts')
        .update(payload)
        .eq('id', editingReceipt.id);
      if (updateError) {
        setError(updateError.message);
        setSaving(false);
        return;
      }
    } else {
      const { error: insertError } = await supabase.from('receipts').insert(payload);
      if (insertError) {
        setError(insertError.message);
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    setSuccess(editingReceipt ? 'Receipt updated successfully!' : 'Receipt saved successfully!');
    onSaved();
    if (!editingReceipt) {
      setForm(emptyReceiptInput());
      setSiblings([]);
    }
    setTimeout(() => setSuccess(''), 3000);
  };

  const handleClear = () => {
    setForm(emptyReceiptInput());
    setSiblings([]);
    setSignature(null);
    onClearEdit();
    setError('');
    setSuccess('');
  };

  const previewData: Receipt = {
    ...form,
    total_amount: total,
    collector_signature: signature,
    id: editingReceipt?.id || 'preview',
    created_at: editingReceipt?.created_at || new Date().toISOString(),
  };

  return (
    <div className="space-y-5">
      {editingReceipt && (
        <div className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5">
          <span className="text-sm text-amber-800 font-medium">Editing Receipt #{editingReceipt.bill_no}</span>
          <button onClick={handleClear} className="text-amber-700 hover:text-amber-900 text-sm font-medium flex items-center gap-1">
            <X size={14} /> Cancel Edit
          </button>
        </div>
      )}

      {!editingReceipt && prevPending > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-800">
          <span className="font-semibold">Note:</span> this student already has{' '}
          <span className="font-bold">{formatCurrency(prevPending)}</span> in pending dues from earlier
          receipts. Any amount paid above this bill's total will automatically go toward clearing it.
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700 flex items-center gap-2">
          <X size={16} /> {error}
        </div>
      )}
      {success && (
        <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-700 flex items-center gap-2">
          <ReceiptIcon size={16} /> {success}
        </div>
      )}

      {/* Bill No & Date */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Bill No.</label>
          <input
            type="text"
            value={form.bill_no}
            onChange={(e) => updateField('bill_no', e.target.value)}
            placeholder="e.g. 001"
            className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Date</label>
          <input
            type="date"
            value={form.bill_date}
            onChange={(e) => updateField('bill_date', e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
          />
        </div>
      </div>

      {/* Student & Guardian Info */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-1">
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Student's Name <span className="text-gray-400 text-xs">(use + for multiple)</span>
          </label>
          <div className="relative">
            <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={form.student_name}
              onChange={(e) => updateField('student_name', e.target.value)}
              placeholder="Nitesh + Riya"
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Standard / Class</label>
          <div className="relative">
            <GraduationCap size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <select
              value={form.standard}
              onChange={(e) => updateField('standard', e.target.value)}
              className="w-full rounded-lg border border-gray-300 pl-9 pr-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition appearance-none bg-white"
            >
              {STANDARDS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Guardian's Name</label>
          <input
            type="text"
            value={form.guardian_name}
            onChange={(e) => updateField('guardian_name', e.target.value)}
            placeholder="Guardian name"
            className="w-full rounded-lg border border-gray-300 px-3.5 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
          />
        </div>
      </div>

      {/* Live dues status */}
      {form.student_name.trim() && (
        <div
          className={`flex items-center gap-2.5 rounded-xl px-4 py-3 border text-sm ${
            prevPending > 0
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-green-50 border-green-200 text-green-700'
          }`}
        >
          {prevPending > 0 ? (
            <>
              <AlertTriangle size={17} className="shrink-0" />
              <span className="font-semibold">
                Pending Dues: {formatCurrency(prevPending)}
              </span>
              <span className="text-xs text-red-500/80 hidden sm:inline">
                (from earlier receipts — payments above this bill's total clear it automatically)
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 size={17} className="shrink-0" />
              <span className="font-semibold">No Pending Dues (Cleared)</span>
            </>
          )}
        </div>
      )}

      {/* New Admission + Fees Paid for Month(s) */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <label className="text-sm font-medium text-gray-700">
            <CalendarDays size={14} className="inline mr-1 -mt-0.5" />
            Fees Paid for Month(s)
          </label>
          <button
            type="button"
            onClick={toggleNewAdmission}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              form.months.toUpperCase().includes(NEW_ADMISSION_TAG)
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            <Sparkles size={13} /> New Admission
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {MONTHS.map((m) => {
            const selected = form.months.split(',').map((s) => s.trim()).includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => togglePaidMonth(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  selected
                    ? 'bg-green-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>

      {/* Siblings on the same bill */}
      {siblings.map((sib, i) => (
        <div key={sib.label} className="bg-blue-50 border border-blue-200 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-blue-800 flex items-center gap-1">
              <UserPlus size={13} /> Sibling {sib.label} — same Bill No.
            </p>
            <button
              type="button"
              onClick={() => setSiblings((prev) => prev.filter((_, j) => j !== i))}
              className="text-blue-400 hover:text-red-600"
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={sib.name}
              onChange={(e) =>
                setSiblings((prev) => prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))
              }
              placeholder={`Sibling ${sib.label} name`}
              className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            />
            <select
              value={sib.standard}
              onChange={(e) =>
                setSiblings((prev) => prev.map((x, j) => (j === i ? { ...x, standard: e.target.value } : x)))
              }
              className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
            >
              {STANDARDS.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        </div>
      ))}
      {siblings.length < 2 && (
        <button
          type="button"
          onClick={addSibling}
          className="flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 transition"
        >
          <UserPlus size={15} /> Add Sibling {siblings.length === 0 ? '(B)' : '(C)'}
        </button>
      )}

      {/* Pending Dues for Month(s) */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          <AlertTriangle size={14} className="inline mr-1 -mt-0.5" />
          Pending Dues for Month(s) <span className="text-gray-400 text-xs">(optional)</span>
        </label>
        <div className="flex flex-wrap gap-2">
          {MONTHS.map((m) => {
            const selected = form.due_months.split(',').map((s) => s.trim()).includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleDueMonth(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  selected
                    ? 'bg-amber-500 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>

      {/* Amount & Payment Mode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Total Fee Structure (from Particulars)
          </label>
          <div className="relative">
            <IndianRupee size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={formatCurrency(total)}
              readOnly
              className="w-full rounded-lg border border-gray-200 bg-gray-50 pl-9 pr-3.5 py-2.5 text-sm font-bold text-gray-700 cursor-not-allowed"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Payment Mode</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => updateField('payment_mode', 'cash')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                form.payment_mode === 'cash'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <Wallet size={15} /> Cash
            </button>
            <button
              type="button"
              onClick={() => updateField('payment_mode', 'online')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                form.payment_mode === 'online'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              <CreditCard size={15} /> Online
            </button>
          </div>
        </div>
      </div>

      {/* Amount Paid by Guardian & Remaining Dues */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Amount Paid by Guardian (₹)
          </label>
          <div className="relative">
            <IndianRupee size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="number"
              min={0}
              value={form.amount_paid || ''}
              onChange={(e) => updateAmountPaid(parseFloat(e.target.value) || 0)}
              placeholder="0"
              className="w-full rounded-lg border border-green-300 bg-green-50 pl-9 pr-3.5 py-2.5 text-sm font-bold text-green-700 focus:border-green-500 focus:ring-2 focus:ring-green-100 outline-none transition"
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">This is the actual amount collected from the parent.</p>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Remaining Dues (₹) <span className="text-gray-400 text-xs">(auto-calculated, editable)</span>
          </label>
          <div className="relative">
            <IndianRupee size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="number"
              min={0}
              value={form.remaining_dues || ''}
              onChange={(e) => updateField('remaining_dues', parseFloat(e.target.value) || 0)}
              placeholder="0"
              className="w-full rounded-lg border border-amber-300 bg-amber-50 pl-9 pr-3.5 py-2.5 text-sm font-bold text-amber-700 focus:border-amber-500 focus:ring-2 focus:ring-amber-100 outline-none transition"
            />
          </div>
          <p className="text-xs text-gray-400 mt-1">Auto-fills as Total Fee minus Amount Paid.</p>
        </div>
      </div>

      {/* Particulars Table */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Particulars</label>
        <div className="rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 w-12">#</th>
                <th className="text-left text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5">Particular</th>
                <th className="text-right text-xs font-semibold text-gray-500 uppercase tracking-wider px-4 py-2.5 w-40">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {PARTICULAR_FIELDS.map((field, i) => (
                <tr key={field.key} className="hover:bg-gray-50/50 transition">
                  <td className="px-4 py-2 text-sm text-gray-400">{i + 1}</td>
                  <td className="px-4 py-2 text-sm text-gray-700">{field.label}</td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      min={0}
                      value={form[field.key] || ''}
                      onChange={(e) => updateField(field.key, parseFloat(e.target.value) || 0)}
                      placeholder="0"
                      className="w-full rounded-md border border-gray-200 px-2.5 py-1.5 text-sm text-right focus:border-red-500 focus:ring-2 focus:ring-red-100 outline-none transition"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-red-50 border-t-2 border-red-200">
                <td colSpan={2} className="px-4 py-3 text-right text-sm font-bold text-red-800 uppercase tracking-wide">
                  Total Amount Due
                </td>
                <td className="px-4 py-3">
                  <div className="text-right text-lg font-bold text-red-700">
                    {formatCurrency(total)}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="text-xs text-gray-400 mt-1.5">
          Total Fee Structure is the sum above. Amount Paid by Guardian is collected separately.
        </p>
      </div>

      {/* Collector Signature */}
      {!editingReceipt && <SignaturePad onChange={setSignature} />}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex-1 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white font-semibold px-5 py-3 rounded-xl text-sm transition shadow-sm"
        >
          <Save size={17} /> {saving ? 'Saving...' : editingReceipt ? 'Update Receipt' : 'Save Receipt'}
        </button>
        <button
          type="button"
          onClick={() => setShowPreview(true)}
          className="flex-1 flex items-center justify-center gap-2 bg-white border-2 border-red-200 hover:bg-red-50 text-red-700 font-semibold px-5 py-3 rounded-xl text-sm transition"
        >
          <Eye size={17} /> Preview & Print
        </button>
        <button
          type="button"
          onClick={handleClear}
          className="flex items-center justify-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold px-5 py-3 rounded-xl text-sm transition"
        >
          <Plus size={17} /> New
        </button>
      </div>

      {showPreview && (
        <ReceiptPreview receipt={previewData} onClose={() => setShowPreview(false)} />
      )}
    </div>
  );
}
