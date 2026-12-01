import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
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
