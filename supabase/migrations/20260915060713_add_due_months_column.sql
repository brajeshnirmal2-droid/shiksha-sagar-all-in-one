/*
# Add due_months column to receipts table

1. Changes
- Add `due_months` (text, default '') to the `receipts` table to store which months have pending dues.
- This is separate from the existing `months` field which tracks "Fees Paid for Month(s)".

2. Notes
- The column is nullable-safe with a default empty string so existing rows are not affected.
- No data is lost; this is purely additive.
*/

ALTER TABLE receipts ADD COLUMN IF NOT EXISTS due_months text NOT NULL DEFAULT '';
