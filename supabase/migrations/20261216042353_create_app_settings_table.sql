-- Fresh settings table for admin/staff passwords (old school_settings is not
-- visible to the Data API schema cache).
CREATE TABLE IF NOT EXISTS public.app_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  admin_password text NOT NULL DEFAULT 'admin123',
  staff_password text NOT NULL DEFAULT 'shiksha123',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY anon_select_app_settings ON public.app_settings
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY anon_insert_app_settings ON public.app_settings
  FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY anon_update_app_settings ON public.app_settings
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY anon_delete_app_settings ON public.app_settings
  FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings TO anon, authenticated;

INSERT INTO public.app_settings (id, admin_password, staff_password)
VALUES (1, 'admin123', 'shiksha123')
ON CONFLICT (id) DO NOTHING;