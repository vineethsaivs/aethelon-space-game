import { defineConfig } from 'vite'
import glsl from 'vite-plugin-glsl'

// Vite config for AETHELON. The glsl plugin lets shaders/*.glsl be imported as
// strings so the overnight build can author hero shaders in their own files.
export default defineConfig({
  plugins: [glsl()],
  server: { host: true, open: true },
  build: { target: 'esnext', sourcemap: true },
})
