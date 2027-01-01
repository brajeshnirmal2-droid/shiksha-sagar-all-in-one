import { type Receipt, formatCurrency, formatDate } from '@/types/receipt';

export interface StudentSummary {
  name: string;
  standard: string;
  guardianName: string;
  totalPaid: number;
  pendingDues: number;
  cashPaid: number;
  onlinePaid: number;
  receiptCount: number;
  lastPaymentDate: string;
  dueMonths: string;
  receipts: Receipt[];
}

export function duesOf(receipt: Receipt): number {
  return Math.max(0, (receipt.remaining_dues || 0) - (receipt.dues_settled || 0));
}

function latestReceiptOf(receipts: Receipt[]): Receipt | null {
  if (receipts.length === 0) return null;
  return receipts.reduce((latest, r) => {
    const rTime = new Date(r.bill_date).getTime() || 0;
    const lTime = new Date(latest.bill_date).getTime() || 0;
    if (rTime !== lTime) return rTime > lTime ? r : latest;
    // Same date: the later-created receipt wins
    return new Date(r.created_at).getTime() > new Date(latest.created_at).getTime() ? r : latest;
  });
}

export function computeStudents(receipts: Receipt[]): StudentSummary[] {
  const map = new Map<string, StudentSummary>();
  for (const r of receipts) {
    const key = r.student_name.trim();
    let s = map.get(key);
    if (!s) {
      s = {
        name: key,
        standard: r.standard,
        guardianName: r.guardian_name,
        totalPaid: 0,
        pendingDues: 0,
        cashPaid: 0,
        onlinePaid: 0,
        receiptCount: 0,
        lastPaymentDate: r.bill_date,
        dueMonths: '',
        receipts: [],
      };
      map.set(key, s);
    }
    s.totalPaid += r.amount_paid || 0;
    if (r.payment_mode === 'cash') s.cashPaid += r.amount_paid || 0;
    else s.onlinePaid += r.amount_paid || 0;
    s.receiptCount += 1;
    s.receipts.push(r);
    if (new Date(r.bill_date).getTime() >= new Date(s.lastPaymentDate).getTime()) {
      s.lastPaymentDate = r.bill_date;
      s.standard = r.standard;
      s.guardianName = r.guardian_name;
    }
  }
  const list = Array.from(map.values());
  for (const s of list) {
    // Pending dues come from the student's LATEST receipt only — a new
    // receipt replaces the old dues balance rather than adding to it.
    const latest = latestReceiptOf(s.receipts);
    s.pendingDues = latest ? duesOf(latest) : 0;
    s.dueMonths = latest && duesOf(latest) > 0 && latest.due_months ? latest.due_months : '';
  }
  return list.sort(
    (a, b) => b.pendingDues - a.pendingDues || a.name.localeCompare(b.name)
  );
}

export function studentPendingBefore(
  receipts: Receipt[],
  name: string,
  excludeId?: string
): number {
  const key = name.trim().toLowerCase();
  if (!key) return 0;
  const others = receipts.filter(
    (r) => r.student_name.trim().toLowerCase() === key && r.id !== excludeId
  );
  if (others.length === 0) return 0;
  // Latest receipt wins: its remaining balance is the student's dues
  const latest = others.reduce((a, b) => {
    const aTime = new Date(a.bill_date).getTime() || 0;
    const bTime = new Date(b.bill_date).getTime() || 0;
    if (aTime !== bTime) return bTime > aTime ? b : a;
    return new Date(b.created_at).getTime() > new Date(a.created_at).getTime() ? b : a;
  });
  return duesOf(latest);
}

export function receiptMessage(r: Receipt): string {
  return [
    'Fee Receipt - Shiksha Sagar Academy',
    `Bill No: ${r.bill_no} | Date: ${formatDate(r.bill_date)}`,
    `Student: ${r.student_name} | Class: ${r.standard}`,
    `Guardian: ${r.guardian_name}`,
    '-----------------------------------',
    `FEES PAID FOR MONTH(S): ${r.months}`,
    `PAYMENT MODE: ${r.payment_mode === 'cash' ? 'Cash (Offline)' : 'Online'}`,
    `AMOUNT PAID: ${formatCurrency(r.amount_paid || 0)}`,
    `REMAINING DUES (THIS BILL): ${formatCurrency(r.remaining_dues || 0)}`,
    `PENDING DUES FOR MONTH(S): ${r.due_months || 'None'}`,
  ].join('\n');
}

export function duesReminderMessage(s: StudentSummary): string {
  const lines = [
    'Fee Reminder - Shiksha Sagar Academy',
    `Dear Parent of ${s.name} (Class: ${s.standard}),`,
    '',
    `Total Fees Paid so far: ${formatCurrency(s.totalPaid)}`,
    `PENDING DUES: ${formatCurrency(s.pendingDues)}`,
  ];
  if (s.dueMonths) lines.push(`Pending for month(s): ${s.dueMonths}`);
  lines.push('', 'Kindly clear the pending dues at your earliest convenience.', 'Thank you!');
  return lines.join('\n');
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// ---------- New Admission tag & siblings ----------
// Both live inside existing text columns (months / student_name) so no new
// top-level column is ever needed in Supabase.
export const NEW_ADMISSION_TAG = '[NEW ADMISSION]';

export function isTaggedNewAdmission(months: string): boolean {
  return (months || '').toUpperCase().includes(NEW_ADMISSION_TAG);
}

export interface SiblingEntry {
  label: string; // (A), (B), (C)
  name: string;
  standard: string;
}

// Student names support sibling entries like "(A) Nitesh - III (B) Riya - Nur".
// Plain names (no sibling markers) parse as a single unnamed entry.
export function parseSiblings(raw: string): SiblingEntry[] {
  const out: SiblingEntry[] = [];
  const re = /\(([A-Z])\)\s*([^()]+?)\s*(?:-\s*([^()]+?)\s*)?(?=\([A-Z]\)|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw || '')) !== null) {
    const name = (m[2] || '').trim();
    if (name) out.push({ label: `(${m[1].toUpperCase()})`, name, standard: (m[3] || '').trim() });
  }
  if (out.length === 0 && (raw || '').trim()) {
    out.push({ label: '(A)', name: raw.trim(), standard: '' });
  }
  return out;
}

export function composeStudentName(entries: SiblingEntry[]): string {
  return entries
    .filter((e) => e.name.trim())
    .map((e) => `${e.label} ${e.name.trim()} - ${e.standard || ''}`.replace(/ - $/, ''))
    .join(' ');
}
