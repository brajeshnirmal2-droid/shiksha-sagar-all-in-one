/*
# Add Admin/Staff roles, dues settlement tracking, and Pre-Nursery support

1. Changes
- Add `admin_key` (text, NOT NULL, default 'admin123') to `school_settings`: a separate password for the Admin role. The existing `access_key` continues to work as the Staff password.
- Add `dues_settled` (numeric 12,2, NOT NULL, default 0) to `receipts`: stores how much of a receipt's payment went toward clearing previously pending dues (money paid beyond the current bill's total). Existing rows default to 0 so no data changes.

2. Modified tables
- `receipts`: new column `dues_settled` (additive only, existing rows untouched).
- `school_settings`: new column `admin_key` (additive only).

3. Functions
- Replace `verify_access_key(p_key text)`: now RETURNS TEXT — 'admin' if the key matches admin_key, 'staff' if it matches the staff access_key, NULL otherwise. Still SECURITY DEFINER so the anon-key client can log in without reading the stored keys.

4. Security
- RLS on `receipts` and `school_settings` is unchanged (single-tenant shared school tool; SELECT/INSERT/UPDATE/DELETE already allowed to anon + authenticated).
- Revoke direct column SELECT on `admin_key` from anon/authenticated (same treatment as `access_key`) so passwords are never readable, only verifiable via the function.
- GRANT EXECUTE on `verify_access_key(text)` to anon, authenticated.

5. Notes
- Purely additive; no existing receipts, students, or settings rows are modified or deleted.
*/

ALTER TABLE receipts ADD COLUMN IF NOT EXISTS dues_settled numeric(12,2) NOT NULL DEFAULT 0;

ALTER TABLE school_settings ADD COLUMN IF NOT EXISTS admin_key text NOT NULL DEFAULT 'admin123';

REVOKE SELECT (admin_key) ON school_settings FROM anon, authenticated;

DROP FUNCTION IF EXISTS verify_access_key(text);

CREATE OR REPLACE FUNCTION verify_access_key(p_key text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin text;
  v_staff text;
BEGIN
  SELECT admin_key, access_key INTO v_admin, v_staff FROM school_settings WHERE id = 1;
  IF v_admin IS NOT NULL AND v_admin = p_key THEN
    RETURN 'admin';
  END IF;
  IF v_staff IS NOT NULL AND v_staff = p_key THEN
    RETURN 'staff';
  END IF;
  RETURN NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION verify_access_key(text) TO anon, authenticated;
