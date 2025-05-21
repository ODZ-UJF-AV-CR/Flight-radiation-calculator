import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined,
      },
    },
  },
  server: {
    fs: {
      allow: ['.'],
    },
  },
  resolve: {
    alias: {
      cesium: resolve(__dirname, 'node_modules/cesium'),
    },
  },
  publicDir: 'public',
});
