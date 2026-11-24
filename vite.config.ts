// Vite and Vitest config: React plugin, tests under tests/, and a dev proxy sending /api to `wrangler dev` (port 8788).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const API = 'http://localhost:8788';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: API,
        changeOrigin: true,
        // dev only: a page served here sends this port as Origin while the Worker sees the target, so /api/ask's same-origin check
        // would 403. Only this server's own origin is rewritten; any other origin still reaches the Worker unchanged.
        configure: (proxy) => proxy.on('proxyReq', (out, incoming) => { if (incoming.headers.origin === `http://${incoming.headers.host}`) out.setHeader('origin', API); }),
      },
    },
  },
  test: { include: ['tests/**/*.test.{ts,tsx}'] },
});
