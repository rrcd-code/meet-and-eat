import { createClient } from '@supabase/supabase-js';
import { resolveSupabaseUrl } from './supabase-url';

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const url = resolveSupabaseUrl(rawUrl, window.location.origin);

if (!url || !anonKey) {
  throw new Error('Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example)');
}

export const supabase = createClient(url, anonKey);
