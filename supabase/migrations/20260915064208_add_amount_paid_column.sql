/*
# Add amount_paid column to receipts table

1. Changes
- Add `amount_paid` (integer, default 0) to store the actual amount paid by the guardian.
- This is separate from `total_amount` (the fee structure total) and `remaining_dues` (the unpaid balance).

2. Notes
- The column is additive with a default of 0 so existing rows are not affected.
- No data is lost.
*/

ALTER TABLE receipts ADD COLUMN IF NOT EXISTS amount_paid integer NOT NULL DEFAULT 0;
