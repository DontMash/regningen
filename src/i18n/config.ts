import type { CompilerOptions } from '@inlang/paraglide-js'

export const locales = ['de', 'en'] as const
/** The language used when neither a choice nor the browser decides. */
export const sourceLocale = 'de'

/** The public page contract also drives production offline preparation. */
export const localizedPages = [
  { internal: '/', de: '/de', en: '/en' },
  { internal: '/invoice', de: '/de/rechnung', en: '/en/invoice' },
  { internal: '/invoices', de: '/de/rechnungen', en: '/en/invoices' },
  {
    internal: '/invoices/:number',
    de: '/de/rechnungen/:number',
    en: '/en/invoices/:number',
  },
  { internal: '/settings', de: '/de/einstellungen', en: '/en/settings' },
  {
    internal: '/settings/profile',
    de: '/de/einstellungen/profil',
    en: '/en/settings/profile',
  },
  {
    internal: '/settings/invoices',
    de: '/de/einstellungen/rechnungen',
    en: '/en/settings/invoices',
  },
  {
    internal: '/settings/licenses',
    de: '/de/einstellungen/lizenzen',
    en: '/en/settings/licenses',
  },
] as const

export const paraglideOptions = {
  project: './project.inlang',
  outdir: './src/paraglide',
  outputStructure: 'message-modules',
  emitTsDeclarations: true,
  trailingSlash: 'never',
  cookieName: 'regningen.locale',
  cookieSameSite: 'lax',
  cookieSecure: 'auto',
  routeStrategies: [
    '/healthz',
    '/robots.txt',
    '/sitemap.xml',
    '/llms.txt',
    '/third-party-notices.txt',
    '/sw.js',
    '/manifest.webmanifest',
    '/manifest-:locale.webmanifest',
    '/assets/:path(.*)?',
    '/_serverFn/:path(.*)?',
    '/favicon.svg',
    '/social-preview:variant(.*).png',
  ].map((match) => ({ match, exclude: true })),
  strategy: ['url', 'cookie', 'preferredLanguage', 'baseLocale'],
  urlPatterns: [
    ...localizedPages.map((page) => ({
      pattern: page.internal,
      localized: [
        ['de', page.de],
        ['en', page.en],
      ] as Array<['de' | 'en', string]>,
    })),
    {
      pattern: '/:path(.*)?',
      localized: [
        ['de', '/de/:path(.*)?'],
        ['en', '/en/:path(.*)?'],
      ],
    },
  ],
} satisfies CompilerOptions
