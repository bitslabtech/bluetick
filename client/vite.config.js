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
// saw the homepage title and canonical on /about, /faq, /blog … and an empty page (the text only
// appears after JavaScript runs). After the build, write one HTML file per public page with that
// page's own tags AND its text inside <div id="root">. nginx serves /about from about.html.
//
// Page text comes from two places (see client/nginx.conf, "server-side includes"):
//  - nginx asks the API (/api/seo-render/body) while serving the page, so Superadmin edits and blog
//    posts show up straight away;
//  - if the API has nothing to add (or is down), nginx uses the copy rendered here at build time
//    (src/seo/prerender.jsx renders the real React page).
// React replaces all of it as soon as the app starts.
function publicPageHeads() {
  let outDir = 'dist'
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const stripHead = (html) => html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name=["'](?:description|robots)["'][^>]*>/gi, '')
    .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
    .replace(/<meta\s+(?:property|name)=["'](?:og|twitter):[^"']*["'][^>]*>/gi, '')

  // Plain links every page carries, so crawlers can move around the site without JavaScript
  const nav = [['/', 'Home'], ['/pricing', 'Pricing'], ['/blog', 'Blog'], ['/faq', 'FAQ'], ['/about', 'About Us'], ['/contact', 'Contact'], ['/partner', 'Partner with Us'], ['/login', 'Log in'], ['/register', 'Start Free Trial']]
  const legal = [['/privacy', 'Privacy Policy'], ['/terms', 'Terms of Service'], ['/refund-policy', 'Refund Policy']]
  const links = (list) => list.map(([href, label]) => `<a href="${href}" class="hover:text-indigo-600">${esc(label)}</a>`).join(' ')
  const header = `<header class="mx-auto flex max-w-7xl flex-wrap gap-4 px-4 py-6 text-sm font-semibold text-slate-700"><a href="/" class="font-extrabold text-slate-900">OneDash</a> ${links(nav.slice(1))}</header>`
  const footer = `<footer class="mx-auto flex max-w-7xl flex-wrap gap-4 border-t border-slate-200 px-4 py-8 text-sm text-slate-500">${links([...nav.slice(1, 7), ...legal])} <span>© ${new Date().getFullYear()} OneDash by Bitslab Technologies</span></footer>`

  // The text above is for visitors without JavaScript (most AI crawlers). Browsers that run the app
  // would otherwise flash it, plain, before the real page appears, so they get a spinner instead.
  // CSS only: it applies when scripting is on, and shows the text anyway if the app hasn't started
  // after 8 seconds. React removes all of this when it mounts.
  const loading = `<style>.ssr-loader{display:none}@media (scripting:enabled){.ssr-text{visibility:hidden;animation:ssr-show 0s 8s forwards}.ssr-loader{display:block;position:fixed;top:50%;left:50%;width:40px;height:40px;margin:-20px;border:4px solid #e0e7ff;border-top-color:#6366f1;border-radius:50%;animation:ssr-spin .8s linear infinite,ssr-hide 0s 8s forwards}}@keyframes ssr-show{to{visibility:visible}}@keyframes ssr-hide{to{visibility:hidden}}@keyframes ssr-spin{to{transform:rotate(360deg)}}</style><div class="ssr-loader" aria-hidden="true"></div>`

  // <div id="root"> with nginx SSI: API copy if it has one, else `fallback`
  const rootWith = (fallback) => `<div id="root">${loading}<div class="ssr-text">${header}<!--# block name="body" -->${fallback}<!--# endblock --><!--# include virtual="/__ssr?t=body&p=$ssr_path" stub="body" -->${footer}</div></div>`
  const fillRoot = (html, fallback) => html.replace(/<div id="root">\s*<\/div>/, () => rootWith(fallback))

  async function renderBuiltInPages() {
    let server
    try {
      const { createServer } = await import('vite')
      server = await createServer({
        root, configFile: false, logLevel: 'error', appType: 'custom',
        plugins: [react()],
        server: { middlewareMode: true, hmr: false, watch: null },
        optimizeDeps: { noDiscovery: true, include: [] }, // no dependency scan: this server only renders a few pages
      })
      const mod = await server.ssrLoadModule('/src/seo/prerender.jsx')
      const out = {}
      for (const route of mod.prerenderRoutes) {
        try { out[route] = mod.render(route) } catch (e) { console.warn(`[public-page-heads] could not prerender ${route}:`, e.message) }
      }
      return out
    } catch (e) {
      console.warn('[public-page-heads] prerender skipped:', e.message) // pages still get their own tags
      return {}
    } finally {
      await server?.close()
    }
  }

  return {
    name: 'public-page-heads',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    async closeBundle() {
      const { PUBLIC_PAGES, SITE_URL, SITE_NAME, OG_IMAGE, OG_IMAGE_ALT } = await import('./src/seo/publicPages.js')
      const base = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
      const bodies = await renderBuiltInPages()
      const simple = (title, description) => `<main class="mx-auto max-w-5xl px-4 pt-28 pb-12"><h1 class="mb-4 text-4xl font-extrabold text-slate-900">${esc(title)}</h1><p class="text-lg text-slate-600">${esc(description)}</p></main>`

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
          `<meta property="og:image" content="${esc(OG_IMAGE)}" />`,
          `<meta property="og:image:width" content="1200" />`,
          `<meta property="og:image:height" content="630" />`,
          `<meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:title" content="${esc(page.title)}" />`,
          `<meta name="twitter:description" content="${esc(page.description)}" />`,
          `<meta name="twitter:image" content="${esc(OG_IMAGE)}" />`,
        ].join('\n  ')
        let html = stripHead(base).replace('</head>', () => `  ${tags}\n</head>`)
        // Log in / sign up screens are forms; no text worth adding
        if (!page.robots?.includes('noindex')) {
          html = fillRoot(html, bodies[route] || simple(page.title.replace(/ - OneDash$/, ''), page.description))
        }
        fs.writeFileSync(path.join(outDir, `${route.slice(1)}.html`), html)
      }

      // home.html: the homepage (index.html stays the plain shell for the app's own screens).
      // Title, description, canonical and the link-preview tags come from the API (Superadmin →
      // Landing page → SEO) while nginx serves the page; the tags from index.html are the fallback
      // when the API has nothing or is down. JSON-LD stays as written in index.html.
      const homeFallback = [
        /<title>[\s\S]*?<\/title>/i,
        /<meta\s+name=["']description["'][^>]*>/i,
        /<link\s+rel=["']canonical["'][^>]*>/i,
        /<meta\s+(?:property|name)=["'](?:og|twitter):[^"']*["'][^>]*>/gi,
      ].flatMap((re) => base.match(re) || []).join('\n  ')
      const home = stripHead(base).replace('</head>', () => `  <!--# block name="head" -->${homeFallback}<!--# endblock --><!--# include virtual="/__ssr?t=head&p=$ssr_path" stub="head" -->\n</head>`)
      fs.writeFileSync(path.join(outDir, 'home.html'), fillRoot(home, simple(
        'WhatsApp Business API platform for marketing, sales and support',
        'Broadcast campaigns, no-code chatbots, a shared team inbox, Click-to-WhatsApp ads and your own online store, on the official WhatsApp Cloud API.'
      )))

      // vcard.html: digital business cards (/vecards/<slug>). Link-preview tags come from the API
      // (name, photo, bio of that card) while nginx serves the page; React does the rest.
      const vcard = stripHead(base)
        .replace(/<script\s+type=["']application\/ld\+json["']\s*>[\s\S]*?<\/script>/gi, '')
        .replace('</head>', () => `  <!--# block name="head" --><title>${esc(SITE_NAME)}</title><!--# endblock --><!--# include virtual="/__ssr?t=head&p=$ssr_path" stub="head" -->\n</head>`)
      fs.writeFileSync(path.join(outDir, 'vcard.html'), vcard)

      // dynamic.html: blog posts and /p/ pages. Title, canonical and schema come from the API.
      // If the API can't be reached, the page still loads (without a canonical rather than a wrong one).
      const dynamic = stripHead(base)
        .replace(/<script\s+type=["']application\/ld\+json["']\s*>[\s\S]*?<\/script>/gi, '')
        .replace('</head>', () => `  <!--# block name="head" --><title>${esc(SITE_NAME)}</title><!--# endblock --><!--# include virtual="/__ssr?t=head&p=$ssr_path" stub="head" -->\n</head>`)
      fs.writeFileSync(path.join(outDir, 'dynamic.html'), fillRoot(dynamic, ''))

      // 404.html: nginx serves it with HTTP 404 for unknown URLs. Same app, so the visitor still
      // gets the not-found screen, but with noindex and no canonical claiming to be the homepage.
      const notFound = stripHead(base)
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
