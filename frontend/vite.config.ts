import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import Inspector from 'vite-plugin-react-inspector'
import path from 'path'

export default defineConfig(({ command }) => ({
  plugins: [react(), ...(command === 'serve' ? [Inspector()] : [])],
  server: {
    allowedHosts: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    extensions: ['.tsx', '.ts', '.jsx', '.js', '.json'],
  },
  build: {
    sourcemap: true,
  },
  css: {
    devSourcemap: true,
  },
}))
