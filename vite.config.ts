import { defineConfig } from 'vite'

// Vite config for AETHELON. Hero shaders are authored as tagged template strings
// inside TypeScript modules (see src/shaders/ and the celestial modules), so no
// GLSL-file plugin is needed; that avoids a broken transform that wrapped every
// .ts module as a string export.
export default defineConfig({
  server: { host: true, open: false },
  build: { target: 'esnext', sourcemap: true },
})
