/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const REACT_PACKAGES = ['react', 'react-dom', 'react-router', 'react-router-dom', 'scheduler'];

// The repository keeps one .env at its root, so Vite reads VITE_* from there.
export default defineConfig({
  plugins: [react()],
  envDir: '..',
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // Screens are lazy chunks; compile them when the server starts, not on
    // the first visit, so the first page load (and the e2e run) is not slow.
    warmup: {
      clientFiles: [
        './src/main.tsx',
        './src/features/**/*Page.tsx',
        './src/features/fridges/FridgeSwitcher.tsx',
        './src/features/fridge/ActivityFeed.tsx',
        './src/features/fridge/AddProductSheet.tsx',
        './src/features/calories/CalorieSettings.tsx',
      ],
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Libraries every screen needs get their own long-cached files, so an
        // app change does not make the phone download them again.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (REACT_PACKAGES.some((name) => id.includes(`/node_modules/${name}/`))) {
            return 'vendor-react';
          }
          if (id.includes('@tanstack')) return 'vendor-query';
          if (id.includes('@sentry')) return 'vendor-sentry';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
