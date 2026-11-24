// Sign-in input checks and the safe messages shown for each failure. Raw upstream errors, tokens and emails never reach the UI, a log or a URL;
// the same message is shown whether or not an address already has an account (no user enumeration).
export type AuthFailure = 'invalid-email' | 'invalid-code' | 'rate-limit' | 'network' | 'unconfigured' | 'unknown';
export type AuthResult = { ok: true } | { ok: false; message: string };

export const CODE_LENGTH = 6; // Supabase's default email code length; the README says to keep the project on it
export const EMAIL_MAX = 254;

// The one switch for email-code sign-in. Off: the sign-in block shows Google only. Turn it on once the Supabase email templates contain
// {{ .Token }} (that needs custom SMTP), and set the Legal text in LegalPage.tsx back to mention the code. The code flow stays in the repo, unused.
export const EMAIL_LOGIN = false;

export const MESSAGES: Record<AuthFailure, string> = {
  'invalid-email': 'Enter a valid email address.',
  'invalid-code': 'That code is not right or has expired. Check it, or ask for a new one.',
  'rate-limit': 'Too many tries for now. Wait a few minutes, then try again.',
  network: 'Could not reach the sign-in service. Check your connection and try again.',
  unconfigured: 'Sign-in is not set up yet.',
  unknown: 'Something went wrong. Try again in a moment.',
};

export const CODE_INCOMPLETE = 'Enter all 6 digits of the code.';

export const fail = (kind: AuthFailure): AuthResult => ({ ok: false, message: MESSAGES[kind] });

// Simple on purpose (local@domain.tld, no spaces); the server is the real check. Classes exclude '.', so matching is linear.
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;

// Trimmed, lower-cased address, or null when it is not usable.
export const normalizeEmail = (raw: string): string | null => {
  const email = raw.trim().toLowerCase();
  return email.length <= EMAIL_MAX && EMAIL_RE.test(email) ? email : null;
};

export const isCode = (value: string): boolean => /^\d{6}$/.test(value);

type ErrorLike = { code?: unknown; status?: unknown; name?: unknown };

// Maps a Supabase auth error (or a thrown fetch error) to a failure kind by its code and status only, never by its text.
export const classifyError = (err: unknown, context: 'send' | 'verify'): AuthFailure => {
  const { code, status, name } = (typeof err === 'object' && err !== null ? err : {}) as ErrorLike;
  if (err instanceof TypeError || name === 'AuthRetryableFetchError' || status === 0) return 'network';
  if (status === 429 || (typeof code === 'string' && code.includes('rate_limit'))) return 'rate-limit';
  if (context === 'verify' && (code === 'otp_expired' || status === 400 || status === 401 || status === 403 || status === 422)) return 'invalid-code';
  if (context === 'send' && code === 'email_address_invalid') return 'invalid-email';
  return 'unknown';
};

export const resultOf = (err: unknown, context: 'send' | 'verify'): AuthResult => (err ? fail(classifyError(err, context)) : { ok: true });
