import { createClient } from '@supabase/supabase-js';

// Direct connection — deliberately ignores env vars so the app always
// talks to the school's own project.
const supabaseUrl = 'https://avostsruciyksaxleoex.supabase.co';
const supabaseAnonKey =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF2b3N0c3J1Y2l5a3NheGxlb2V4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk0NTUwMzcsImV4cCI6MjEwNTAzMTAzN30.K39CsiryKw9I3TrJeUqPcHw2WZATHeNCqFI7vcY8HNQ';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
