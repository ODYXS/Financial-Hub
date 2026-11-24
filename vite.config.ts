// Vite and Vitest config: React plugin, tests under tests/, and a dev proxy sending /api to `wrangler pages dev` (port 8788).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:8788' } },
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
});
