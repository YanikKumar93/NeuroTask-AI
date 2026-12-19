import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@supabase/') || id.includes('\\node_modules\\@supabase\\')) {
            return 'supabase';
          }
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('\\node_modules\\react\\') ||
            id.includes('\\node_modules\\react-dom\\') ||
            id.includes('\\node_modules\\scheduler\\')
          ) {
            return 'react-vendor';
          }
          if (
            id.includes('/node_modules/framer-motion/') ||
            id.includes('/node_modules/motion-dom/') ||
            id.includes('/node_modules/motion-utils/') ||
            id.includes('\\node_modules\\framer-motion\\') ||
            id.includes('\\node_modules\\motion-dom\\') ||
            id.includes('\\node_modules\\motion-utils\\')
          ) {
            return 'motion';
          }
        },
      },
      plugins: [{
        name: 'pcc-precache-manifest',
        generateBundle(_options, bundle) {
          const precache = Object.keys(bundle)
            .filter((file) => /\.(js|css|woff2?|png|svg|webp)$/.test(file))
            .map((file) => `/${file}`);
          this.emitFile({
            type: 'asset',
            fileName: 'precache-manifest.js',
            source: `self.PCC_PRECACHE_URLS = ${JSON.stringify(precache)};`,
          });
        },
      }],
    },
  },
})
