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
        // Function form: the object form let React fall into the recharts chunk,
        // which made every page preload recharts and d3 (900 KB) for nothing.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
          if (/node_modules\/(recharts|victory-vendor|lodash|react-smooth|recharts-scale|eventemitter3|fast-equals|decimal\.js-light|internmap)\//.test(id)) return 'recharts-vendor';
          if (/node_modules\/d3-/.test(id)) return 'd3-vendor';
          return undefined;
        },
      },
    },
  },
});
