// authView decides what a guarded page shows: only signed-in users get the content.
import { describe, expect, it } from 'vitest';
import { authView } from '../src/features/auth/authView';

describe('authView', () => {
  it('maps every status to one view', () => {
    expect(authView('loading')).toBe('skeleton');
    expect(authView('unconfigured')).toBe('unconfigured');
    expect(authView('signed-out')).toBe('sign-in');
    expect(authView('signed-in')).toBe('content');
  });
});
