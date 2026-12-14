import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [react()],
  build: {
    outDir: 'dist',
    // Keep maps for error triage but don't advertise them to browsers.
    sourcemap: 'hidden',
    rollupOptions: {
      output: {
        manualChunks: {
          'recharts-vendor': ['recharts'],
          'd3-vendor': ['d3-selection', 'd3-force', 'd3-drag', 'd3-zoom', 'd3-scale', 'd3-scale-chromatic'],
        },
      },
    },
  },
});
