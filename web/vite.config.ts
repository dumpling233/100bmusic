import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(async ({ mode }) => ({
  base: './',
  // Use a literal string so Vite can drop unused network paths in the fixed edition.
  define:
    mode === 'embedded'
      ? {
          __MUSIC_CATALOG__: JSON.stringify(
            JSON.stringify((await import('./public/catalog.json')).default),
          ),
        }
      : {},
  plugins: [react(), tailwind()],
  build: {
    rollupOptions: {
      output: { manualChunks: { storage: ['dexie'], react: ['react', 'react-dom/client'] } },
    },
  },
}))
