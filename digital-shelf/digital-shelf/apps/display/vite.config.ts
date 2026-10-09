import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In `vite` dev mode the display is served under /display-app/ so the Control Center dev server can
// proxy it on the SAME origin. Demo sync relies on localStorage + BroadcastChannel, which are per-origin.
// Production builds use "/" for an independent Netlify site, or DISPLAY_BASE=/display-app/ for the single-origin demo bundle.
export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/display-app/' : process.env.DISPLAY_BASE || '/',
  plugins: [react(), tailwindcss()],
  server: { host: '0.0.0.0', port: 5174, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4174, allowedHosts: true },
  build: { target: 'es2022', sourcemap: false },
}));
