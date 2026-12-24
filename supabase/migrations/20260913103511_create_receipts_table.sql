/*
# Create receipts table for Shiksha Sagar Academy

1. New Tables
- `receipts`
  - `id` (uuid, primary key)
  - `bill_no` (text, not null) — manually entered bill number
  - `bill_date` (date, not null) — date on the receipt
  - `student_name` (text, not null) — student name(s), supports multiple with "+"
  - `standard` (text, not null) — class from Nur to V
  - `guardian_name` (text, not null) — guardian's name
  - `months` (text, not null) — months the fee is for (e.g. "JAN, FEB")
  - `remaining_dues` (numeric, default 0) — pending amount after this payment
  - `payment_mode` (text, not null) — 'cash' or 'online'
  - `admission_fee` (numeric, default 0)
  - `registration_fee` (numeric, default 0)
  - `monthly_fee` (numeric, default 0)
  - `dues_fee` (numeric, default 0)
  - `admission_kit` (numeric, default 0)
  - `examination_fee` (numeric, default 0)
  - `conveyance` (numeric, default 0)
  - `dress` (numeric, default 0)
  - `book` (numeric, default 0)
  - `sweater` (numeric, default 0)
  - `miscellaneous` (numeric, default 0)
  - `total_amount` (numeric, not null) — auto-calculated sum of all particulars
  - `created_at` (timestamptz, default now()) — when the receipt was saved

2. Security
- Enable RLS on `receipts`.
- Allow anon + authenticated full CRUD (single-tenant app, no sign-in screen).
- Data is intentionally shared/public across the school admin tool.
*/

CREATE TABLE IF NOT EXISTS receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_no text NOT NULL,
  bill_date date NOT NULL,
  student_name text NOT NULL,
  standard text NOT NULL,
  guardian_name text NOT NULL,
  months text NOT NULL,
  remaining_dues numeric(12,2) NOT NULL DEFAULT 0,
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash', 'online')),
  admission_fee numeric(12,2) NOT NULL DEFAULT 0,
  registration_fee numeric(12,2) NOT NULL DEFAULT 0,
  monthly_fee numeric(12,2) NOT NULL DEFAULT 0,
  dues_fee numeric(12,2) NOT NULL DEFAULT 0,
  admission_kit numeric(12,2) NOT NULL DEFAULT 0,
  examination_fee numeric(12,2) NOT NULL DEFAULT 0,
  conveyance numeric(12,2) NOT NULL DEFAULT 0,
  dress numeric(12,2) NOT NULL DEFAULT 0,
  book numeric(12,2) NOT NULL DEFAULT 0,
  sweater numeric(12,2) NOT NULL DEFAULT 0,
  miscellaneous numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_receipts" ON receipts;
CREATE POLICY "anon_select_receipts" ON receipts FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_receipts" ON receipts;
CREATE POLICY "anon_insert_receipts" ON receipts FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_receipts" ON receipts;
CREATE POLICY "anon_update_receipts" ON receipts FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_receipts" ON receipts;
CREATE POLICY "anon_delete_receipts" ON receipts FOR DELETE
  TO anon, authenticated USING (true);

-- Index for sorting by date and searching
CREATE INDEX IF NOT EXISTS idx_receipts_bill_date ON receipts (bill_date);
CREATE INDEX IF NOT EXISTS idx_receipts_created_at ON receipts (created_at);
CREATE INDEX IF NOT EXISTS idx_receipts_student_name ON receipts (student_name);
CREATE INDEX IF NOT EXISTS idx_receipts_bill_no ON receipts (bill_no);
