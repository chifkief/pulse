export const SITE_URL = (
  import.meta.env.VITE_SITE_URL || 'https://pulse-production-ec4c3de3.up.railway.app'
).replace(/\/$/, '')
if (!/^https?:\/\//.test(SITE_URL) || new URL(SITE_URL).origin !== SITE_URL)
  throw new Error('VITE_SITE_URL must be an HTTP(S) origin without a path, query or fragment')
export const HOME_TITLE = 'Pulse — Website Uptime & Performance Monitoring'
export const HOME_DESCRIPTION =
  'Monitor website and API availability, response times and incident history with Pulse. Real HTTP checks and a monitoring dashboard. Created by Phutow.'

export function pageMetadata(path: string) {
  if (path === '/')
    return {
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      canonical: SITE_URL + '/',
      index: true,
    }
  if (path === '/login')
    return {
      title: 'Sign in | Pulse',
      description:
        'Sign in to Pulse to manage your website and API monitors and review availability, response times and incidents.',
      canonical: SITE_URL + '/login',
      index: false,
    }
  if (path === '/register')
    return {
      title: 'Create an account | Pulse',
      description:
        'Create your Pulse account to monitor public websites and APIs, view response times and follow incident history.',
      canonical: SITE_URL + '/register',
      index: false,
    }
  return {
    title: 'Workspace | Pulse',
    description: 'Private Pulse monitoring workspace. Sign in to access your account.',
    canonical: '',
    index: false,
  }
}

export const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Person', '@id': SITE_URL + '/#author', name: 'Phutow' },
    {
      '@type': 'WebSite',
      '@id': SITE_URL + '/#website',
      name: 'Pulse',
      url: SITE_URL + '/',
      author: { '@id': SITE_URL + '/#author' },
    },
    {
      '@type': 'WebApplication',
      '@id': SITE_URL + '/#application',
      name: 'Pulse',
      alternateName: 'Pulse — Website Uptime & Performance Monitoring',
      url: SITE_URL + '/',
      description: HOME_DESCRIPTION,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web browser',
      author: { '@id': SITE_URL + '/#author' },
    },
    {
      '@type': 'WebPage',
      '@id': SITE_URL + '/#webpage',
      name: HOME_TITLE,
      url: SITE_URL + '/',
      description: HOME_DESCRIPTION,
      isPartOf: { '@id': SITE_URL + '/#website' },
      about: { '@id': SITE_URL + '/#application' },
    },
  ],
}

export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!,
  )
export const jsonLd = () => JSON.stringify(structuredData).replace(/</g, '\\u003c')

export function metadataHtml(path: string) {
  const meta = pageMetadata(path)
  const tag = (name: string, content: string, property = false) =>
    `<meta ${property ? 'property' : 'name'}="${name}" content="${escapeHtml(content)}" />`
  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    tag('description', meta.description),
    tag('author', 'Phutow'),
    tag(
      'robots',
      meta.index ? 'index, follow, max-image-preview:large' : 'noindex, nofollow, nosnippet',
    ),
    ...(meta.canonical ? [`<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`] : []),
    ...(meta.canonical
      ? [
          tag('og:type', 'website', true),
          tag('og:site_name', 'Pulse', true),
          tag('og:title', meta.title, true),
          tag('og:description', meta.description, true),
          tag('og:url', meta.canonical, true),
          tag('og:image', SITE_URL + '/og-image.png', true),
          tag('og:image:width', '1200', true),
          tag('og:image:height', '630', true),
          tag(
            'og:image:alt',
            'Pulse — Website Uptime & Performance Monitoring. Created by Phutow.',
            true,
          ),
          tag('twitter:card', 'summary_large_image'),
          tag('twitter:title', meta.title),
          tag('twitter:description', meta.description),
          tag('twitter:image', SITE_URL + '/og-image.png'),
          tag(
            'twitter:image:alt',
            'Pulse — Website Uptime & Performance Monitoring. Created by Phutow.',
          ),
        ]
      : []),
    ...(meta.index
      ? [`<script id="pulse-jsonld" type="application/ld+json">${jsonLd()}</script>`]
      : []),
  ].join('\n')
}

export function updateMetadata(path: string) {
  document.head
    .querySelectorAll(
      '[data-pulse-seo], meta[name="description"], meta[name="author"], meta[name="robots"], meta[property^="og:"], meta[name^="twitter:"], link[rel="canonical"], #pulse-jsonld',
    )
    .forEach((node) => node.remove())
  document.head.querySelector('title')?.remove()
  const template = document.createElement('template')
  template.innerHTML = metadataHtml(path)
  for (const node of Array.from(template.content.children)) {
    node.setAttribute('data-pulse-seo', '')
    document.head.append(node)
  }
}
