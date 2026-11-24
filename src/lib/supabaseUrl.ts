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

// The browser key is the public one: a "publishable" key (sb_publishable_...) or the older anon JWT (eyJ..., three parts). Anything else (the project id,
// a secret key, a stray quote) would let Google sign-in finish but break the session, so it counts as not set up. A secret key never belongs in the browser.
export const cleanKey = (raw: string | undefined): string | null => {
  const key = raw?.trim();
  if (!key) return null;
  return /^sb_publishable_[A-Za-z0-9_-]{8,}$/.test(key) || /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key) ? key : null;
};
