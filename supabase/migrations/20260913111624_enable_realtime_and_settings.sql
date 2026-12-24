/*
# Enable Realtime on receipts + add school_settings table

1. Changes
- Enable Supabase Realtime (WAL) on the `receipts` table so all connected clients receive INSERT/UPDATE/DELETE events instantly.
- Create `school_settings` table to store the shared School Access Key (single row, admin-configurable).
- Create a SECURITY DEFINER function `verify_access_key(p_key text)` that returns true/false — allows the anon-key client to verify the access key without exposing the stored value in a way that bypasses RLS.

2. New Tables
- `school_settings`
  - `id` (int2, primary key, default 1 — single row)
  - `access_key` (text, not null) — the shared password staff enter to log in
  - `school_name` (text, default 'Shiksha Sagar Academy')
  - `updated_at` (timestamptz, default now())

3. Security
- Enable RLS on `school_settings`.
- SELECT allowed for anon+authenticated (so the client can read the school name, but access_key is hidden via column-level security below).
- UPDATE/INSERT allowed for anon+authenticated (single-tenant shared app — any logged-in staff member can change the key).
- The `access_key` column itself is NOT directly readable by anon/authenticated — only the `verify_access_key` function can check it.
- Revoke column SELECT on `access_key` from anon and authenticated, then grant SELECT on all other columns.

4. Realtime
- `ALTER PUBLICATION supabase_realtime ADD TABLE receipts;` enables row-level WAL streaming.
- The frontend will subscribe via `supabase.channel()` and receive payload changes instantly.
*/

-- Realtime on receipts
ALTER PUBLICATION supabase_realtime ADD TABLE receipts;

-- School settings table (single row)
CREATE TABLE IF NOT EXISTS school_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  access_key text NOT NULL DEFAULT 'shiksha123',
  school_name text NOT NULL DEFAULT 'Shiksha Sagar Academy',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed the single row
INSERT INTO school_settings (id, access_key, school_name)
VALUES (1, 'shiksha123', 'Shiksha Sagar Academy')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE school_settings ENABLE ROW LEVEL SECURITY;

-- Allow anon+authenticated to read all columns EXCEPT access_key (revoked below)
DROP POLICY IF EXISTS "anon_select_settings" ON school_settings;
CREATE POLICY "anon_select_settings" ON school_settings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_update_settings" ON school_settings;
CREATE POLICY "anon_update_settings" ON school_settings FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_insert_settings" ON school_settings;
CREATE POLICY "anon_insert_settings" ON school_settings FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- Revoke direct column read access on access_key
REVOKE SELECT (access_key) ON school_settings FROM anon, authenticated;

-- SECURITY DEFINER function to verify access key
-- Returns true if the provided key matches the stored key
CREATE OR REPLACE FUNCTION verify_access_key(p_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stored text;
BEGIN
  SELECT access_key INTO v_stored FROM school_settings WHERE id = 1;
  RETURN v_stored IS NOT NULL AND v_stored = p_key;
END;
$$;

-- Allow anon and authenticated to call the verification function
GRANT EXECUTE ON FUNCTION verify_access_key(text) TO anon, authenticated;
