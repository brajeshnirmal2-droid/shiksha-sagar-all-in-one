export interface Receipt {
  id: string;
  bill_no: string;
  bill_date: string;
  student_name: string;
  standard: string;
  guardian_name: string;
  months: string;
  due_months: string;
  remaining_dues: number;
  dues_settled: number;
  amount_paid: number;
  payment_mode: 'cash' | 'online';
  admission_fee: number;
  registration_fee: number;
  monthly_fee: number;
  dues_fee: number;
  admission_kit: number;
  examination_fee: number;
  conveyance: number;
  dress: number;
  book: number;
  sweater: number;
  miscellaneous: number;
  total_amount: number;
  collector_signature: string | null;
  created_at: string;
}

// ---- Live table adapter ----
// The hosted table stores: id, bill_no, date, student_name, class,
// guardian_name, fees_paid_months, payment_mode ('Cash'|'Online'),
// amount_paid, remaining_dues, pending_dues_months, particulars (json),
// total_amount, created_at.

export interface ParticularItem {
  qty: number;
  name: string;
  amount: number;
}

interface LiveReceiptRow {
  id: string;
  bill_no: string;
  date: string;
  student_name: string;
  class: string;
  guardian_name: string;
  fees_paid_months: string;
  payment_mode: string;
  amount_paid: number;
  remaining_dues: number;
  pending_dues_months: string;
  particulars: ParticularItem[] | null;
  total_amount: number;
  collector_signature?: string | null;
  created_at: string;
}

export interface ReceiptInput {
  bill_no: string;
  bill_date: string;
  student_name: string;
  standard: string;
  guardian_name: string;
  months: string;
  due_months: string;
  remaining_dues: number;
  dues_settled: number;
  amount_paid: number;
  payment_mode: 'cash' | 'online';
  admission_fee: number;
  registration_fee: number;
  monthly_fee: number;
  dues_fee: number;
  admission_kit: number;
  examination_fee: number;
  conveyance: number;
  dress: number;
  book: number;
  sweater: number;
  miscellaneous: number;
  total_amount: number;
  collector_signature: string | null;
}

const PARTICULAR_NAMES: Record<string, string> = {
  admission_fee: 'Admission Fee',
  registration_fee: 'Registration',
  monthly_fee: 'Monthly Fee',
  dues_fee: 'Dues Fee',
  admission_kit: 'Admission Kit',
  examination_fee: 'Exam Fee',
  conveyance: 'Conveyance',
  dress: 'Dress',
  book: 'Book',
  sweater: 'Sweater',
  miscellaneous: 'Miscellaneous',
};

type FeeFields = Pick<
  Receipt,
  | 'admission_fee' | 'registration_fee' | 'monthly_fee' | 'dues_fee'
  | 'admission_kit' | 'examination_fee' | 'conveyance' | 'dress'
  | 'book' | 'sweater' | 'miscellaneous'
>;

const NAME_TO_FIELD: Record<string, keyof FeeFields> = {
  'admission fee': 'admission_fee',
  registration: 'registration_fee',
  'registration fee': 'registration_fee',
  'monthly fee': 'monthly_fee',
  'dues fee': 'dues_fee',
  'admission kit': 'admission_kit',
  'exam fee': 'examination_fee',
  'examination fee': 'examination_fee',
  conveyance: 'conveyance',
  dress: 'dress',
  book: 'book',
  sweater: 'sweater',
  miscellaneous: 'miscellaneous',
};

export function liveRowToReceipt(row: LiveReceiptRow): Receipt {
  const fees: FeeFields = {
    admission_fee: 0, registration_fee: 0, monthly_fee: 0, dues_fee: 0,
    admission_kit: 0, examination_fee: 0, conveyance: 0, dress: 0,
    book: 0, sweater: 0, miscellaneous: 0,
  };
  for (const p of row.particulars || []) {
    const field = NAME_TO_FIELD[(p.name || '').trim().toLowerCase()];
    if (field) fees[field] += (p.qty || 1) * (p.amount || 0);
  }
  return {
    id: row.id,
    bill_no: row.bill_no ?? '',
    bill_date: row.date ?? '',
    student_name: row.student_name ?? '',
    standard: row.class ?? '',
    guardian_name: row.guardian_name ?? '',
    months: row.fees_paid_months ?? '',
    due_months: row.pending_dues_months ?? '',
    remaining_dues: Number(row.remaining_dues) || 0,
    dues_settled: 0,
    amount_paid: Number(row.amount_paid) || 0,
    payment_mode: (row.payment_mode || 'Cash').toLowerCase() === 'online' ? 'online' : 'cash',
    ...fees,
    total_amount: Number(row.total_amount) || 0,
    collector_signature: (row as { collector_signature?: string | null }).collector_signature ?? null,
    created_at: row.created_at ?? '',
  };
}

export function receiptInputToLive(input: ReceiptInput): Record<string, unknown> {
  const particulars: ParticularItem[] = [];
  for (const [field, name] of Object.entries(PARTICULAR_NAMES)) {
    const amount = (input as unknown as Record<string, number>)[field] || 0;
    if (amount > 0) particulars.push({ qty: 1, name, amount });
  }
  const live: Record<string, unknown> = {
    bill_no: input.bill_no,
    date: input.bill_date,
    student_name: input.student_name,
    class: input.standard,
    guardian_name: input.guardian_name,
    fees_paid_months: input.months,
    payment_mode: input.payment_mode === 'online' ? 'Online' : 'Cash',
    amount_paid: input.amount_paid,
    remaining_dues: input.remaining_dues,
    pending_dues_months: input.due_months,
    particulars,
    total_amount: input.total_amount,
  };
  if (input.collector_signature) live.collector_signature = input.collector_signature;
  return live;
}

export const PARTICULAR_FIELDS: { key: keyof Pick<ReceiptInput, 'admission_fee' | 'registration_fee' | 'monthly_fee' | 'dues_fee' | 'admission_kit' | 'examination_fee' | 'conveyance' | 'dress' | 'book' | 'sweater' | 'miscellaneous'>; label: string }[] = [
  { key: 'admission_fee', label: 'Admission Fee' },
  { key: 'registration_fee', label: 'Registration Fee' },
  { key: 'monthly_fee', label: 'Monthly Fee' },
  { key: 'dues_fee', label: 'Dues Fee' },
  { key: 'admission_kit', label: 'Admission Kit' },
  { key: 'examination_fee', label: 'Examination Fee' },
  { key: 'conveyance', label: 'Conveyance' },
  { key: 'dress', label: 'Dress' },
  { key: 'book', label: 'Book' },
  { key: 'sweater', label: 'Sweater' },
  { key: 'miscellaneous', label: 'Miscellaneous' },
];

export const STANDARDS = ['Pre-Nursery', 'Nur', 'LKG', 'UKG', 'I', 'II', 'III', 'IV', 'V'];

export const MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

export type Role = 'admin' | 'staff' | 'teacher';

export function emptyReceiptInput(): ReceiptInput {
  return {
    bill_no: '',
    bill_date: new Date().toISOString().slice(0, 10),
    student_name: '',
    standard: 'Pre-Nursery',
    guardian_name: '',
    months: '',
    due_months: '',
    remaining_dues: 0,
    dues_settled: 0,
    amount_paid: 0,
    payment_mode: 'cash',
    admission_fee: 0,
    registration_fee: 0,
    monthly_fee: 0,
    dues_fee: 0,
    admission_kit: 0,
    examination_fee: 0,
    conveyance: 0,
    dress: 0,
    book: 0,
    sweater: 0,
    miscellaneous: 0,
    total_amount: 0,
    collector_signature: null,
  };
}

export function calculateTotal(input: ReceiptInput): number {
  return PARTICULAR_FIELDS.reduce((sum, f) => sum + (input[f.key] || 0), 0);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
