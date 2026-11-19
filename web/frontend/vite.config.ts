import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import Inspector from 'vite-plugin-react-inspector'
import path from 'path'
import fs from 'fs'

// Vite 7 + Rollup 4 don't apply resolve.extensions to absolute aliased paths.
// This plugin explicitly resolves @/ imports by probing the filesystem.
function resolveAtAlias(srcDir: string): Plugin {
  const exts = ['.tsx', '.ts', '.jsx', '.js']
  return {
    name: 'resolve-at-alias',
    enforce: 'pre',
    resolveId(id: string) {
      if (!id.startsWith('@/')) return null
      const abs = path.resolve(srcDir, id.slice(2))
      if (path.extname(abs)) return null // already has extension, skip
      for (const ext of exts) {
        if (fs.existsSync(abs + ext)) return abs + ext
        const idx = path.join(abs, `index${ext}`)
        if (fs.existsSync(idx)) return idx
      }
      return null
    },
  }
}

export default defineConfig(({ command }) => ({
  plugins: [
    resolveAtAlias(path.resolve(__dirname, './src')),
    react(),
    ...(command === 'serve' && process.env.PLAYWRIGHT_TEST !== '1' ? [Inspector()] : []),
  ],
  server: {
    allowedHosts: true,
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      input: {
        portal: path.resolve(__dirname, 'index.html'),
        terminal: path.resolve(__dirname, 'terminal.html'),
      },
    },
  },
  css: {
    devSourcemap: true,
  },
}))
