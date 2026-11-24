// Reads the auth context; throws if used outside AuthProvider.
import { useContext } from 'react';
import { AuthContext } from './AuthProvider';

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
