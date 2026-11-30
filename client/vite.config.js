import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import viteCompression from 'vite-plugin-compression'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))

// Lucide icon files the app imports by name (e.g. `import { Send, Users } from 'lucide-react'`).
// Without grouping, Rollup emits one ~1 KB file per icon (~200 files), so every page needed 15–80
// requests and menu clicks felt slow. These icons go into ONE shared, long-cached "icons" file
// (~23 KB gzip). The full icon set — pulled in only by the store menu icon picker via
// `import * as Icons` — is deliberately NOT included, so it stays in its own file for those pages.
function appIconFiles() {
  try {
    const barrel = fs.readFileSync(path.join(root, 'node_modules/lucide-react/dist/esm/lucide-react.js'), 'utf8')
    const fileByName = new Map()
    for (const m of barrel.matchAll(/export \{([^}]+)\} from '\.\/icons\/([^']+)'/g))
      for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/)[1]; if (n) fileByName.set(n, m[2]) }
    const used = new Set()
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f)
        if (fs.statSync(p).isDirectory()) walk(p)
        else if (/\.(jsx?|tsx?)$/.test(f))
          for (const m of fs.readFileSync(p, 'utf8').matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g))
            for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/)[0]; if (fileByName.has(n)) used.add(fileByName.get(n)) }
      }
    }
    walk(path.join(root, 'src'))
    return used
  } catch (e) {
    console.warn('[vite] icon grouping skipped:', e.message) // build still works, just with per-icon files
    return new Set()
  }
}
const APP_ICONS = appIconFiles()

// The frontend is served as static files by nginx, so every URL gets the same index.html and Google
// saw the homepage title and canonical on /about, /faq, /blog … After the build, write one copy of
// index.html per public page with that page's own tags. nginx serves /about from about.html.
function publicPageHeads() {
  let outDir = 'dist'
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return {
    name: 'public-page-heads',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    async closeBundle() {
      const { PUBLIC_PAGES, SITE_URL, SITE_NAME } = await import('./src/seo/publicPages.js')
      const base = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
      for (const [route, page] of Object.entries(PUBLIC_PAGES)) {
        const url = `${SITE_URL}${route}`
        const tags = [
          `<title>${esc(page.title)}</title>`,
          `<meta name="description" content="${esc(page.description)}" />`,
          `<meta name="robots" content="${esc(page.robots || 'index, follow')}" />`,
          `<link rel="canonical" href="${esc(url)}" />`,
          `<meta property="og:type" content="website" />`,
          `<meta property="og:site_name" content="${esc(SITE_NAME)}" />`,
          `<meta property="og:title" content="${esc(page.title)}" />`,
          `<meta property="og:description" content="${esc(page.description)}" />`,
          `<meta property="og:url" content="${esc(url)}" />`,
          `<meta name="twitter:card" content="summary" />`,
          `<meta name="twitter:title" content="${esc(page.title)}" />`,
          `<meta name="twitter:description" content="${esc(page.description)}" />`,
        ].join('\n  ')
        const html = base
          .replace(/<title>[\s\S]*?<\/title>/i, '')
          .replace(/<meta\s+name=["'](?:description|robots)["'][^>]*>/gi, '')
          .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
          .replace(/<meta\s+(?:property|name)=["'](?:og|twitter):[^"']*["'][^>]*>/gi, '')
          .replace('</head>', () => `  ${tags}\n</head>`)
        fs.writeFileSync(path.join(outDir, `${route.slice(1)}.html`), html)
      }

      // 404.html: nginx serves it with HTTP 404 for unknown URLs. Same app, so the visitor still
      // gets the not-found screen, but with noindex and no canonical claiming to be the homepage.
      const notFound = base
        .replace(/<title>[\s\S]*?<\/title>/i, '')
        .replace(/<meta\s+name=["'](?:description|robots)["'][^>]*>/gi, '')
        .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
        .replace(/<meta\s+(?:property|name)=["'](?:og|twitter):[^"']*["'][^>]*>/gi, '')
        .replace(/<script\s+type=["']application\/ld\+json["']\s*>[\s\S]*?<\/script>/gi, '')
        .replace('</head>', () => `  <title>Page not found - ${esc(SITE_NAME)}</title>\n  <meta name="robots" content="noindex" />\n</head>`)
      fs.writeFileSync(path.join(outDir, '404.html'), notFound)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Gzip compression for all built assets
    viteCompression({ algorithm: 'gzip', ext: '.gz' }),
    // Brotli compression — ~15-25% smaller than gzip for modern browsers
    viteCompression({ algorithm: 'brotliCompress', ext: '.br' }),
    publicPageHeads(),
  ],
  // Prevent Vite from eagerly pre-bundling heavy libraries that should only
  // load on-demand when their lazy page chunk is first navigated to.
  optimizeDeps: {
    include: ['use-sync-external-store/shim/with-selector.js'],
    exclude: ['@xyflow/react', 'framer-motion', '@dnd-kit/core', '@dnd-kit/sortable', '@dnd-kit/utilities']
  },
  // Drop console and debugger statements in production builds for smaller size and security
  esbuild: {
    drop: process.env.NODE_ENV === 'production' ? ['console', 'debugger'] : [],
  },
  build: {
    outDir: process.env.BUILD_OUT_DIR || 'dist',
    emptyOutDir: true,
    modulePreload: false, // Keep disabled so Vite doesn't preload lazy chunks in index.html
    cssCodeSplit: true,   // Split CSS per-route chunk — reduces render-blocking CSS size
    chunkSizeWarningLimit: 600, // Suppress noise for known large vendor chunks
    minify: 'esbuild',    // Native esbuild minifier — fast, reliable, and memory-safe
    rollupOptions: {
      // NOTE: Do NOT set treeshake.moduleSideEffects: false — it strips CSS imports
      // which are side-effect-only (import './index.css') and breaks all styling.
      output: {
        // Rollup splits chunks at dynamic-import boundaries, so lazy pages keep their heavy
        // dependencies (recharts, @xyflow, etc.) out of the landing page bundle.
        // The one exception is icons: group the app's named icons into one shared file (see above).
        manualChunks(id) {
          const icon = id.match(/lucide-react\/dist\/esm\/icons\/([^/]+\.js)$/)
          if (icon && APP_ICONS.has(icon[1])) return 'icons'
          if (/lucide-react\/dist\/esm\/(Icon|createLucideIcon|defaultAttributes|shared\/|context)/.test(id)) return 'icons'
        }
      }
    }
  },
  server: {
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      }
    }
  }
})
