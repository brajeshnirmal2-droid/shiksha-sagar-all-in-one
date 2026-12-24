/*
# Attendance System + Third Role (Attendance Teacher)

1. New Tables
- `students` — school student roster managed by Admin.
  - `id` (uuid, primary key)
  - `name` (text, not null) — student full name
  - `standard` (text, not null) — class, Pre-Nursery to V
  - `guardian_name` (text, default '') — guardian's name
  - `guardian_mobile` (text, default '') — guardian mobile for WhatsApp alerts
  - `created_at` (timestamptz)
  - Unique index on (name, standard) to avoid duplicate roster entries.

- `teacher_attendance` — Step A of the attendance flow: the teacher taking a
  class marks themselves present, which unlocks student attendance.
  - `id` (uuid, primary key)
  - `att_date` (date, not null) — attendance date
  - `class` (text, not null) — class being taken
  - `teacher_name` (text, not null) — teacher who took the class
  - `is_substitute` (boolean, default false) — acting for an absent teacher
  - `note` (text, default '') — optional note (e.g. absent teacher's name)
  - `created_at` (timestamptz)
  - Unique index on (att_date, class): one teacher-record per class per day.

- `student_attendance` — Step B: per-student present/absent marks.
  - `id` (uuid, primary key)
  - `att_date` (date, not null)
  - `class` (text, not null)
  - `student_id` (uuid, nullable, references students.id ON DELETE SET NULL)
  - `student_name` (text, not null) — denormalized so history survives roster edits
  - `status` (text, not null) — 'present' or 'absent'
  - `teacher_name` (text, default '') — which teacher took the class that day
  - `created_at` (timestamptz)
  - Unique index on (att_date, class, student_name).

2. Modified Tables
- `app_settings`: added `teacher_password` (text, not null, default
  'teacher123'). This is the third login role — changeable by Admin in
  Settings and synced to every device through this shared table.

3. Security
- Enable RLS on `students`, `teacher_attendance`, `student_attendance`.
- Single-tenant app with a shared access-key login (no per-user accounts):
  all data is intentionally shared across the school staff, so policies
  allow full CRUD to anon + authenticated, matching the existing receipts
  and app_settings pattern.
- Grant SELECT/INSERT/UPDATE/DELETE on the three new tables to
  anon + authenticated.

4. Important Notes
- NO receipts data is touched: this migration only creates new tables and
  adds one column to app_settings.
- The receipts table and all existing rows remain exactly as they are.
*/

ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS teacher_password text NOT NULL DEFAULT 'teacher123';

CREATE TABLE IF NOT EXISTS public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  standard text NOT NULL,
  guardian_name text NOT NULL DEFAULT '',
  guardian_mobile text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.teacher_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  att_date date NOT NULL,
  class text NOT NULL,
  teacher_name text NOT NULL,
  is_substitute boolean NOT NULL DEFAULT false,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  att_date date NOT NULL,
  class text NOT NULL,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  student_name text NOT NULL,
  status text NOT NULL CHECK (status IN ('present','absent')),
  teacher_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_name_standard ON public.students (name, standard);
CREATE INDEX IF NOT EXISTS idx_students_standard ON public.students (standard);
CREATE UNIQUE INDEX IF NOT EXISTS idx_teacher_attendance_date_class ON public.teacher_attendance (att_date, class);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_attendance_unique ON public.student_attendance (att_date, class, student_name);
CREATE INDEX IF NOT EXISTS idx_student_attendance_name ON public.student_attendance (student_name);

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_students" ON public.students;
CREATE POLICY "anon_select_students" ON public.students FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_students" ON public.students;
CREATE POLICY "anon_insert_students" ON public.students FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_students" ON public.students;
CREATE POLICY "anon_update_students" ON public.students FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_students" ON public.students;
CREATE POLICY "anon_delete_students" ON public.students FOR DELETE
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_select_teacher_attendance" ON public.teacher_attendance;
CREATE POLICY "anon_select_teacher_attendance" ON public.teacher_attendance FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_teacher_attendance" ON public.teacher_attendance;
CREATE POLICY "anon_insert_teacher_attendance" ON public.teacher_attendance
  FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_teacher_attendance" ON public.teacher_attendance;
CREATE POLICY "anon_update_teacher_attendance" ON public.teacher_attendance FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_teacher_attendance" ON public.teacher_attendance;
CREATE POLICY "anon_delete_teacher_attendance" ON public.teacher_attendance FOR DELETE
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_select_student_attendance" ON public.student_attendance;
CREATE POLICY "anon_select_student_attendance" ON public.student_attendance FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_student_attendance" ON public.student_attendance;
CREATE POLICY "anon_insert_student_attendance" ON public.student_attendance FOR INSERT
  TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_student_attendance" ON public.student_attendance;
CREATE POLICY "anon_update_student_attendance" ON public.student_attendance FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_student_attendance" ON public.student_attendance;
CREATE POLICY "anon_delete_student_attendance" ON public.student_attendance FOR DELETE
  TO anon, authenticated USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_attendance TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_attendance TO anon, authenticated;
