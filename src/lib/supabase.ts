// Browser Supabase client. Anon key only (public by design; RLS protects the data). Null when the env vars are unset or the URL is unusable.
import { createClient } from '@supabase/supabase-js';
import { cleanKey, cleanSupabaseUrl } from './supabaseUrl';

const url = cleanSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
const anonKey = cleanKey(import.meta.env.VITE_SUPABASE_ANON_KEY);

export const supabase = url && anonKey ? createClient(url, anonKey) : null;
export const isAuthConfigured = supabase !== null;
