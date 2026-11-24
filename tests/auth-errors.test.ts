// Email and code validation, and the mapping from upstream errors to fixed safe messages.
import { describe, expect, it } from 'vitest';
import { MESSAGES, classifyError, isCode, normalizeEmail, resultOf } from '../src/features/auth/authErrors';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Ana.Lee@Example.COM ')).toBe('ana.lee@example.com');
  });
  it('rejects what is not an address', () => {
    for (const bad of ['', 'a', 'a@b', 'a@b.', '@b.com', 'a b@c.com', 'a@@b.com', 'a@b..com', 'a@.com']) expect(normalizeEmail(bad)).toBeNull();
  });
  it('caps the length at 254 and the local part at 64', () => {
    expect(normalizeEmail(`${'a'.repeat(64)}@${'b'.repeat(40)}.com`)).not.toBeNull();
    expect(normalizeEmail(`${'a'.repeat(65)}@example.com`)).toBeNull();
    expect(normalizeEmail(`a@${'b'.repeat(250)}.com`)).toBeNull();
  });
});

describe('isCode', () => {
  it('is exactly six digits', () => {
    expect(isCode('123456')).toBe(true);
    for (const bad of ['', '12345', '1234567', '12345a', '123 56', '１２３４５６']) expect(isCode(bad)).toBe(false);
  });
});

describe('classifyError', () => {
  it('maps by code and status, not by text', () => {
    expect(classifyError({ code: 'otp_expired', status: 403, message: 'a@b.com secret' }, 'verify')).toBe('invalid-code');
    expect(classifyError({ code: 'over_email_send_rate_limit', status: 429 }, 'send')).toBe('rate-limit');
    expect(classifyError({ status: 429 }, 'verify')).toBe('rate-limit');
    expect(classifyError({ name: 'AuthRetryableFetchError', status: 0 }, 'send')).toBe('network');
    expect(classifyError(new TypeError('Failed to fetch'), 'verify')).toBe('network');
    expect(classifyError({ code: 'email_address_invalid' }, 'send')).toBe('invalid-email');
    expect(classifyError({ status: 500 }, 'send')).toBe('unknown');
    expect(classifyError(null, 'send')).toBe('unknown');
  });
  it('never puts upstream text in the result', () => {
    const r = resultOf({ code: 'otp_expired', status: 403, message: 'token 123456 for a@b.com' }, 'verify');
    expect(r).toEqual({ ok: false, message: MESSAGES['invalid-code'] });
    expect(resultOf(null, 'send')).toEqual({ ok: true });
  });
});
