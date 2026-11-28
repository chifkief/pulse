import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'

const root = new JSDOM(await readFile('dist/index.html', 'utf8')).window.document
assert.equal(root.title, 'Pulse — Website Uptime & Performance Monitoring')
assert.ok(root.querySelector('#root h1'), 'Landing content must exist before JavaScript')
assert.ok(root.querySelector('#features'), 'Existing landing content must be prerendered')
const canonical = root.querySelector('link[rel="canonical"]').href
assert.ok(canonical.startsWith('https://') || canonical.startsWith('http://localhost'))
for (const selector of [
  'meta[name="description"]',
  'meta[property="og:title"]',
  'meta[property="og:image"]',
  'meta[name="twitter:card"]',
  'meta[name="author"]',
])
  assert.ok(root.querySelector(selector), selector)
assert.equal(root.querySelector('meta[name="author"]').content, 'Phutow')
assert.ok(JSON.parse(root.querySelector('#pulse-jsonld').textContent)['@graph'])
assert.ok(!root.querySelector('meta[name="robots"]').content.includes('noindex'))
for (const file of ['app-shell.html', 'login/index.html', 'register/index.html']) {
  const page = new JSDOM(await readFile('dist/' + file, 'utf8')).window.document
  assert.ok(page.querySelector('meta[name="robots"]').content.includes('noindex'), file)
  assert.equal(page.querySelector('#pulse-jsonld'), null)
  assert.ok(!page.querySelector('#root').textContent, 'No user data in built shells')
}
const sitemap = new JSDOM(await readFile('dist/sitemap.xml', 'utf8'), { contentType: 'text/xml' })
  .window.document
assert.equal(sitemap.querySelectorAll('loc').length, 1)
assert.equal(sitemap.querySelector('loc').textContent, canonical)
assert.ok(
  (await readFile('dist/robots.txt', 'utf8')).includes('Sitemap: ' + canonical + 'sitemap.xml'),
)
assert.ok((await readFile('dist/og-image.png')).length > 1000)
console.log(
  'SEO artifact checks passed: prerender, metadata, JSON-LD, canonical, sitemap and private shells',
)
