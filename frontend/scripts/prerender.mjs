import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer, loadEnv } from 'vite'

const server = await createServer({
  mode: 'production',
  server: { middlewareMode: true },
  appType: 'custom',
})
try {
  const { renderLanding } = await server.ssrLoadModule('/src/prerender.tsx')
  const { metadataHtml, SITE_URL, escapeHtml } = await server.ssrLoadModule('/src/seo.ts')
  const env = { ...loadEnv('production', process.cwd(), ''), ...process.env }
  const shell = await readFile('dist/index.html', 'utf8')
  const page = (path, body = '') =>
    shell
      .replace('<!-- pulse-seo -->', metadataHtml(path))
      .replace('<div id="root"></div>', `<div id="root">${body}</div>`)
  await writeFile('dist/app-shell.html', page('/app'))
  let landing = page('/', renderLanding())
  const verification = [
    ['google-site-verification', 'GOOGLE_SITE_VERIFICATION'],
    ['msvalidate.01', 'BING_SITE_VERIFICATION'],
    ['yandex-verification', 'YANDEX_SITE_VERIFICATION'],
  ]
    .filter(([, key]) => env[key])
    .map(([name, key]) => `<meta name="${name}" content="${escapeHtml(env[key])}" />`)
    .join('\n')
  if (verification) landing = landing.replace('<!-- pulse-site-verification -->', verification)
  await writeFile('dist/index.html', landing)
  for (const path of ['/login', '/register']) {
    await mkdir(`dist${path}`, { recursive: true })
    await writeFile(`dist${path}/index.html`, page(path))
  }
  await writeFile(
    'dist/robots.txt',
    `User-agent: *\nAllow: /\n\n# Non-public pages send noindex headers; crawling lets bots read those directives.\nSitemap: ${SITE_URL}/sitemap.xml\n`,
  )
  await writeFile(
    'dist/sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${SITE_URL.replace(/&/g, '&amp;')}/</loc></url></urlset>\n`,
  )
  console.log('Prerendered landing, page metadata, robots.txt and sitemap.xml')
} finally {
  await server.close()
}
