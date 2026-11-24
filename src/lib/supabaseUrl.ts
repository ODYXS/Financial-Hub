// Cleans the two Supabase build variables. Pasting the "Data API" address (https://<ref>.supabase.co/rest/v1/) or a trailing slash would send the
// Google redirect to the wrong path and Supabase answers "No API key found in request", so only the origin is kept. Null when the URL is unusable.
export const cleanSupabaseUrl = (raw: string | undefined): string | null => {
  const text = raw?.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' || url.hostname === 'localhost' || url.hostname === '127.0.0.1' ? url.origin : null;
  } catch {
    return null;
  }
};

export const cleanKey = (raw: string | undefined): string | null => raw?.trim() || null;
