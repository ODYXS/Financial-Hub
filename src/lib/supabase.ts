// Browser Supabase client. Anon key only (public by design; RLS protects the data). Null when the env vars are unset.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && anonKey ? createClient(url, anonKey) : null;
export const isAuthConfigured = supabase !== null;
