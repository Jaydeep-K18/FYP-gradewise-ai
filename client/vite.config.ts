import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The dev server proxies /api to the Express API so the browser sees one origin
// and the httpOnly session cookie works without cross-site settings.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Overridable so a second copy can run beside a developer's own (e.g. for automated checks).
    port: Number(process.env.GRADEWISE_WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {
      '/api': { target: process.env.GRADEWISE_API_URL ?? 'http://localhost:4000', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
