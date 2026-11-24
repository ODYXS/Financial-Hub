// The Supabase URL variable is reduced to its origin, so a pasted Data API address or trailing slash cannot break the Google redirect.
import { describe, expect, it } from 'vitest';
import { cleanKey, cleanSupabaseUrl } from '../src/lib/supabaseUrl';

describe('cleanSupabaseUrl', () => {
  it('keeps a plain project URL', () => {
    expect(cleanSupabaseUrl('https://abc123.supabase.co')).toBe('https://abc123.supabase.co');
  });
  it('drops a trailing slash, a pasted /rest/v1/ path, a query and surrounding spaces', () => {
    expect(cleanSupabaseUrl('https://abc123.supabase.co/')).toBe('https://abc123.supabase.co');
    expect(cleanSupabaseUrl('  https://abc123.supabase.co/rest/v1/ ')).toBe('https://abc123.supabase.co');
    expect(cleanSupabaseUrl('https://abc123.supabase.co/auth/v1?x=1')).toBe('https://abc123.supabase.co');
  });
  it('allows localhost over http for a local Supabase, nothing else over http', () => {
    expect(cleanSupabaseUrl('http://localhost:54321')).toBe('http://localhost:54321');
    expect(cleanSupabaseUrl('http://abc123.supabase.co')).toBeNull();
  });
  it('is null when missing, blank or not a URL', () => {
    for (const bad of [undefined, '', '   ', 'abc123.supabase.co', 'not a url']) expect(cleanSupabaseUrl(bad)).toBeNull();
  });
});

describe('cleanKey', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.c2lnbmF0dXJl';
  it('accepts a publishable key and a legacy anon JWT, trimmed', () => {
    expect(cleanKey(' sb_publishable_AbCd1234_xyz\n')).toBe('sb_publishable_AbCd1234_xyz');
    expect(cleanKey(jwt)).toBe(jwt);
  });
  it('rejects the project id, a secret key, a quoted key, blank and missing', () => {
    for (const bad of ['vvkottxomxfogifpmqtf', 'sb_secret_AbCd1234_xyz', `"${jwt}"`, 'sb_publishable_', '  ', '', undefined]) expect(cleanKey(bad)).toBeNull();
  });
});
