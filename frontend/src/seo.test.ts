import { describe, it, expect } from 'vitest'
import { metadataHtml, pageMetadata, SITE_URL, updateMetadata } from './seo'

describe('public metadata and private route transitions', () => {
  it('uses one factual canonical and author without fabricated offers or ratings', () => {
    updateMetadata('/')
    expect(document.title).toBe('Pulse — Website Uptime & Performance Monitoring')
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      SITE_URL + '/',
    )
    const data = JSON.parse(document.querySelector('#pulse-jsonld')!.textContent!)
    expect(data['@graph'][0].name).toBe('Phutow')
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|offers|price/)
  })
  it('clears public metadata on private navigation and restores it on return', () => {
    updateMetadata('/')
    updateMetadata('/app/monitors/private-id')
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    )
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.querySelector('#pulse-jsonld')).toBeNull()
    expect(document.querySelector('meta[property="og:url"]')).toBeNull()
    expect(document.head.innerHTML).not.toContain('private-id')
    updateMetadata('/')
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
    expect(document.querySelectorAll('#pulse-jsonld')).toHaveLength(1)
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'index, follow',
    )
  })
  it('gives auth pages distinct metadata without indexing them', () => {
    expect(pageMetadata('/login').title).not.toBe(pageMetadata('/register').title)
    expect(metadataHtml('/login')).toContain('noindex')
    expect(metadataHtml('/register')).not.toContain('application/ld+json')
  })
})
