import { defineConfig } from 'vite'

// Vite config for AETHELON. Hero shaders are authored as tagged template strings
// inside TypeScript modules (see src/shaders/ and the celestial modules), so no
// GLSL-file plugin is needed. Three.js is split into its own vendor chunk so the
// app code and the engine cache separately and the bundle is tidy.
export default defineConfig({
  server: { host: true, open: false },
  build: {
    target: 'esnext',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
})
