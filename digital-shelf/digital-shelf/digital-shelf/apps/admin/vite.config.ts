import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const DISPLAY_DEV = process.env.DISPLAY_DEV_URL || 'http://localhost:5174';

// /display-app is proxied to the Display Client dev server so both apps share one origin in demo mode.
const proxy = { '/display-app': { target: DISPLAY_DEV, changeOrigin: true, ws: true } };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true, proxy },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true, proxy: { '/display-app': { target: process.env.DISPLAY_PREVIEW_URL || 'http://localhost:4174', changeOrigin: true } } },
  build: { target: 'es2022', sourcemap: false },
});
