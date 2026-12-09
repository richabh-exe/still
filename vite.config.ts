/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `--mode desktop` builds the Windows app (Tauri, see src-tauri/): same UI,
// plus the desktop bridge. The web build compiles every desktop branch away.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: { __STILL_DESKTOP__: JSON.stringify(mode === 'desktop') },
  clearScreen: mode !== 'desktop',
  server: { port: 5178, strictPort: true },
  preview: { port: 5179 },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}));
