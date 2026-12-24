-- Ensure school_settings is fully granted and force PostgREST schema cache reload
ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.school_settings TO anon, authenticated;

NOTIFY pgrst, 'reload schema';