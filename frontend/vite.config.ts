import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import Inspector from 'vite-plugin-react-inspector'

export default defineConfig(({ command }) => ({
  plugins: [react(), tsconfigPaths(), ...(command === 'serve' ? [Inspector()] : [])],
  server: {
    allowedHosts: true,
  },
  build: {
    sourcemap: true,
  },
  css: {
    devSourcemap: true,
  },
}))
