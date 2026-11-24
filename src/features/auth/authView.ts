// Pure rule for what a guarded page shows, per auth status.
export type AuthStatus = 'loading' | 'signed-in' | 'signed-out' | 'unconfigured';
export type AuthView = 'skeleton' | 'unconfigured' | 'sign-in' | 'content';

const VIEWS: Record<AuthStatus, AuthView> = {
  loading: 'skeleton',
  unconfigured: 'unconfigured',
  'signed-out': 'sign-in',
  'signed-in': 'content',
};

export const authView = (status: AuthStatus): AuthView => VIEWS[status];
