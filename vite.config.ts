import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import { validateReleaseData } from './src/lib/release-data-validation.ts'
import { resolveBuildIdentity } from './src/lib/build-identity.ts'
import packageManifest from './package.json' with { type: 'json' }
import { readEnvironment } from './src/env.ts'
import { compressPublicFiles } from './scripts/compress-public-files.ts'
import { cliRun, injectStep } from './scripts/upload-sourcemaps.ts'
import { devtools } from '@tanstack/devtools-vite'
import { VitePWA } from 'vite-plugin-pwa'
import type { ResolvedVitePWAOptions, VitePluginPWAAPI } from 'vite-plugin-pwa'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import { localizedPages, paraglideOptions } from './src/i18n/config.ts'
import {
  APP_ENTRY_DOCUMENT,
  APP_ENTRY_PATH,
  APP_START_PATH,
  appStartPaths,
  landingPaths,
} from './src/lib/app-entry.ts'

function releaseDataValidation(): Plugin {
  let rootDirectory = process.cwd()

  return {
    name: 'validate-application-release-data',
    apply: 'build',
    configResolved(config) {
      rootDirectory = config.root
    },
    buildStart() {
      try {
        validateReleaseData(rootDirectory)
      } catch (error) {
        this.error(
          error instanceof Error
            ? error.message
            : 'Invalid application release data.',
        )
      }
    },
  }
}

// Nitro's released beta lacks vite:compile:before. Generate once at the start
// of its final environment, before public-asset metadata is compiled. PWA's
// shared-config closeBundle otherwise runs for every environment (upstream #940).
// Remove this compatibility shim when a released first-class integration exists.
function nitroPwa(options: Parameters<typeof VitePWA>[0]): Plugin[] {
  const plugins = VitePWA(options)
  const buildPlugin = plugins.find(
    (plugin) => plugin.name === 'vite-plugin-pwa:build',
  )
  const api: VitePluginPWAAPI | undefined = plugins.find(
    (plugin) => plugin.name === 'vite-plugin-pwa',
  )?.api
  if (!buildPlugin?.closeBundle || !api) {
    throw new Error(
      'PWA build integration changed; review Nitro worker generation.',
    )
  }
  delete buildPlugin.closeBundle
  return [
    ...plugins,
    {
      name: 'nitro-pwa-generation',
      apply: 'build',
      applyToEnvironment: (environment) => environment.name === 'nitro',
      async buildStart() {
        // Nitro records the size and validator of every public file next.
        // Everything that still changes those files therefore belongs here,
        // not after the build.
        if (process.env.RELEASE_BUILD === 'true')
          injectStep({
            env: process.env,
            cwd: process.cwd(),
            run: cliRun,
            log: (message) => console.log(message),
          })
        const generator = await api.pwaAssetsGenerator()
        await generator?.generate()
        await api.generateSW()
        await compressPublicFiles(resolve(process.cwd(), '.output/public'))
      },
    },
  ]
}

function outputFiles(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name)
    return entry.isDirectory()
      ? outputFiles(path)
      : entry.isFile()
        ? [path]
        : []
  })
}

function applicationBuildOutputRevision(
  rootDirectory: string,
  environment: ReturnType<typeof readEnvironment>,
) {
  const outputDirectories = [
    resolve(rootDirectory, '.output/public/assets'),
    resolve(rootDirectory, '.nitro/vite/services/ssr/assets'),
  ]
  const files = outputDirectories.flatMap(outputFiles).sort()
  if (files.length === 0) {
    throw new Error('Application build assets are unavailable for PWA caching.')
  }

  const hash = createHash('sha256')
  // Runtime visibility changes must invalidate cached SSR documents on the next
  // normal build/update too. ORIGIN is deliberately not bundled into the client.
  hash.update(environment.ORIGIN ?? '')
  hash.update(String(environment.TRUST_PROXY))
  // Nitro-only header changes may not change SSR/client asset hashes. Include
  // the policy contract and its runtime rollout input in prepared-document keys.
  hash.update(
    readFileSync(resolve(rootDirectory, 'src/lib/security-policy.ts')),
  )
  hash.update(readFileSync(resolve(rootDirectory, 'src/lib/public-request.ts')))
  hash.update(APP_ENTRY_DOCUMENT)
  hash.update(environment.HSTS_STAGE)
  // The optional analytics collector changes both the CSP and the rendered head.
  hash.update(environment.ANALYTICS_ORIGIN ?? '')
  hash.update(environment.ANALYTICS_WEBSITE_ID ?? '')
  // The optional error tracker changes the CSP and the client bundle's init gate.
  hash.update(environment.ERROR_TRACKING_DSN ?? '')
  for (const file of files) {
    hash.update(file.slice(rootDirectory.length))
    hash.update(readFileSync(file))
  }
  return hash.digest('hex').slice(0, 20)
}

const routeParameter = /:[^/]+/g
const hasNoRouteParameter = (path: string) => !path.includes(':')
/** The Application's pages. The Landing Page always comes from the network. */
const ssrDocumentPaths = localizedPages
  .filter((page) => page.internal !== '/')
  .flatMap((page) => [page.de, page.en].flatMap((path) => [path, `${path}/`]))
  .filter(hasNoRouteParameter)
/**
 * Pages with a route parameter render their content in the client, so one
 * prepared document per page and language stands in for every parameter value.
 */
const shellDocuments = localizedPages
  .flatMap((page) => [page.de, page.en])
  .filter((path) => !hasNoRouteParameter(path))
  .map((path) => ({
    pattern: `^${path.replace(routeParameter, '[^/]+')}/?$`,
    shell: path.replace(routeParameter, 'offline'),
  }))
const preparedDocumentPaths = [
  ...ssrDocumentPaths,
  ...shellDocuments.map(({ shell }) => shell),
  APP_ENTRY_PATH,
]

type RuntimeCachingEntry = NonNullable<
  NonNullable<
    NonNullable<Parameters<typeof VitePWA>[0]>['workbox']
  >['runtimeCaching']
>[number]

/**
 * Navigations to a parameterised page get its prepared shell document. Workbox
 * copies route callbacks into the worker as source text, so the shell table is
 * written into that source instead of being closed over.
 */
function shellDocumentRoute(): RuntimeCachingEntry {
  const shells = JSON.stringify(shellDocuments)
  const findShell = `${shells}.find((entry) => new RegExp(entry.pattern).test(url.pathname))`
  return {
    // Function source is the only form workbox can embed; see above.
    urlPattern: new Function(
      '{ request, url }',
      `return request.mode === 'navigate' && ${findShell} !== undefined`,
    ) as RuntimeCachingEntry['urlPattern'],
    handler: new Function(
      '{ request, url }',
      `const entry = ${findShell}
      return caches
        .match(entry.shell, { ignoreSearch: true })
        .then((response) => response || fetch(request))`,
    ) as RuntimeCachingEntry['handler'],
  }
}

/** Addresses without a language get the entry document, which forwards. */
function appEntryRoute(): RuntimeCachingEntry {
  const paths = JSON.stringify(['/', APP_START_PATH, `${APP_START_PATH}/`])
  return {
    urlPattern: new Function(
      '{ request, url }',
      `return request.mode === 'navigate' && ${paths}.includes(url.pathname)`,
    ) as RuntimeCachingEntry['urlPattern'],
    handler: new Function(
      '{ request }',
      `return caches
        .match(${JSON.stringify(APP_ENTRY_PATH)}, { ignoreSearch: true })
        .then((response) => response || fetch(request))`,
    ) as RuntimeCachingEntry['handler'],
  }
}

/**
 * The Landing Page is never stored, so that it is never outdated. Offline, its
 * address leads to the Invoice page. That has to be a redirect: the router
 * would not recognize the Invoice page under the Landing Page's address.
 */
function landingPageRoute(): RuntimeCachingEntry {
  const destinations = JSON.stringify(
    Object.fromEntries(
      Object.entries(landingPaths).flatMap(([locale, path]) => [
        [path, appStartPaths[locale]],
        [`${path}/`, appStartPaths[locale]],
      ]),
    ),
  )
  return {
    urlPattern: new Function(
      '{ request, url }',
      `return request.mode === 'navigate' && url.pathname in ${destinations}`,
    ) as RuntimeCachingEntry['urlPattern'],
    handler: new Function(
      '{ request, url }',
      `return fetch(request).catch(() =>
        Response.redirect(
          new URL(${destinations}[url.pathname] + url.search, url.origin),
        ),
      )`,
    ) as RuntimeCachingEntry['handler'],
  }
}

const baseManifest = {
  id: '/',
  name: 'regningen',
  short_name: 'regningen',
  lang: 'de',
  description: 'Rechnungen erstellen und als PDF herunterladen.',
  start_url: APP_START_PATH,
  scope: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ec003f',
} as const

function localizedManifest(manifest: object, locale: 'de' | 'en') {
  const messages = JSON.parse(
    readFileSync(
      resolve(process.cwd(), `messages/${locale}/meta.json`),
      'utf8',
    ),
  ) as Record<string, string>
  return {
    ...manifest,
    lang: locale,
    description: messages.meta_manifest_description,
  }
}

function developmentManifests(): Plugin {
  return {
    name: 'localized-development-manifests',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const match = /^\/manifest-(de|en)\.webmanifest(?:\?|$)/.exec(
          request.url ?? '',
        )
        if (!match) return next()
        response.setHeader(
          'Content-Type',
          'application/manifest+json; charset=utf-8',
        )
        response.end(
          JSON.stringify(
            localizedManifest(baseManifest, match[1] as 'de' | 'en'),
          ),
        )
      })
    },
  }
}

function preparePwaWorker(
  options: ResolvedVitePWAOptions,
  environment: ReturnType<typeof readEnvironment>,
) {
  copyServerRenderedStyles()
  if (options.manifest) {
    for (const locale of ['de', 'en'] as const) {
      writeFileSync(
        resolve(process.cwd(), `.output/public/manifest-${locale}.webmanifest`),
        JSON.stringify(localizedManifest(options.manifest, locale)),
      )
    }
  }
  writeFileSync(
    resolve(process.cwd(), `.output/public${APP_ENTRY_PATH}`),
    APP_ENTRY_DOCUMENT,
  )
  const revision = applicationBuildOutputRevision(process.cwd(), environment)
  const generatedEntries = (
    options.workbox.additionalManifestEntries ?? []
  ).filter(
    (entry) =>
      !preparedDocumentPaths.includes(
        typeof entry === 'string' ? entry : entry.url,
      ),
  )
  options.workbox.additionalManifestEntries = [
    ...generatedEntries,
    ...preparedDocumentPaths.map((url) => ({ url, revision })),
  ]
}

// Independent of worker ordering: Nitro does not reliably publish the stylesheet
// referenced by SSR HTML. Removing this copy breaks production stylesheet delivery
// in the isolated PWA journeys. Remove only when those responses pass without it.
function copyServerRenderedStyles() {
  const serverAssetsDirectory = resolve(
    process.cwd(),
    '.nitro/vite/services/ssr/assets',
  )
  if (!existsSync(serverAssetsDirectory)) return

  const publicAssetsDirectory = resolve(process.cwd(), '.output/public/assets')
  mkdirSync(publicAssetsDirectory, { recursive: true })
  for (const filename of readdirSync(serverAssetsDirectory)) {
    if (!filename.endsWith('.css')) continue
    copyFileSync(
      resolve(serverAssetsDirectory, filename),
      resolve(publicAssetsDirectory, filename),
    )
  }
}

const config = defineConfig(({ command, mode }) => {
  // Load before validating or starting Nitro's worker. Vite preserves even empty
  // shell values; Nitro's later dev/build loader must not reinterpret them.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
  const environment = readEnvironment(process.env)
  const buildIdentity = resolveBuildIdentity(
    packageManifest.version,
    command === 'build' ? process.env : {},
  )
  return {
    define: { __BUILD_IDENTITY__: JSON.stringify(buildIdentity) },
    resolve: { tsconfigPaths: true },
    // Fonts and artwork remain origin-served resources under the enforced CSP.
    // Visible sourcemaps (not `hidden`): `sentry-cli sourcemaps inject` skips
    // bundles without a sourceMappingURL comment. Release CI uploads the maps
    // to the error tracker, then strips them from `.output` before packaging.
    build: { assetsInlineLimit: 0, sourcemap: true },
    worker: { format: 'es' },
    optimizeDeps: {
      // Pre-bundling would separate SQLite from its .wasm file.
      exclude: ['@sqlite.org/sqlite-wasm'],
      // Vite's scan does not look into the database worker. Found only on the
      // first database access, these would make it reload every open page.
      include: [
        'drizzle-orm',
        'drizzle-orm/sqlite-core',
        'drizzle-orm/sqlite-proxy',
      ],
    },
    plugins: [
      paraglideVitePlugin(paraglideOptions),
      developmentManifests(),
      releaseDataValidation(),
      nitroPwa({
        strategies: 'generateSW',
        outDir: '.output/public',
        registerType: 'prompt',
        injectRegister: false,
        scope: '/',
        filename: 'sw.js',
        manifestFilename: 'manifest.webmanifest',
        includeAssets: ['favicon.svg', 'third-party-notices.txt'],
        includeManifestIcons: true,
        manifest: baseManifest,
        pwaAssets: {
          config: './pwa-assets.config.ts',
          overrideManifestIcons: true,
          includeHtmlHeadLinks: true,
          injectThemeColor: false,
          integration: {
            publicDir: resolve(process.cwd(), 'public'),
            outDir: resolve(process.cwd(), '.output/public'),
          },
        },
        integration: {
          beforeBuildServiceWorker: (options) =>
            preparePwaWorker(options, environment),
        },
        workbox: {
          navigateFallback: null,
          runtimeCaching: [
            shellDocumentRoute(),
            appEntryRoute(),
            landingPageRoute(),
          ],
          // Prepared documents do not depend on the query, and forwarding
          // keeps whatever query an address came with.
          ignoreURLParametersMatching: [/.*/],
          // VitePWA already injects the base manifest with its own revision.
          // Include localized manifests via globbing, but never the base twice.
          // The entry document has the revision of the prepared documents, so
          // that a policy-only change renews its stored headers too.
          globIgnores: ['**/manifest.webmanifest', `**${APP_ENTRY_PATH}`],
          globPatterns: [
            // SQLite's .wasm file (0.9 MB) makes the database work offline.
            '**/*.{js,mjs,css,html,ico,png,svg,webp,woff,woff2,ttf,eot,webmanifest,wasm}',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          cleanupOutdatedCaches: true,
        },
      }),
      devtools(),
      nitro({
        buildDir: resolve(process.cwd(), '.nitro'),
        rollupConfig: {
          external: [/^@sentry\//],
        },
        // The built runtime (including preview) owns enforcement. Development
        // serves Vite's inline bootstrap/HMR instead and must not use its fallback.
        plugins:
          command === 'build'
            ? [resolve(process.cwd(), 'src/server/plugins/security.ts')]
            : [],
        routeRules: {
          '/sw.js': {
            headers: { 'cache-control': 'no-cache, no-store, must-revalidate' },
          },
          [APP_ENTRY_PATH]: {
            headers: { 'cache-control': 'private, no-store' },
          },
        },
      }),
      tailwindcss(),
      tanstackStart(),
      viteReact(),
      babel({ presets: [reactCompilerPreset()] }),
    ],
  }
})

export default config
