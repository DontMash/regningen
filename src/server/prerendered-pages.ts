import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { readEnvironment } from '../env.ts'
import { resolveDeployment } from '../lib/deployment-policy.ts'
import {
  contentSecurityPolicy,
  deploymentCspOrigins,
} from '../lib/security-policy.ts'

type Environment = ReturnType<typeof readEnvironment>

/** What `scripts/prerender-landing-page.ts` stores beside the built server. */
export type PrerenderedPages = {
  settings: string
  /** By address: the HTML file and the SHA-256 hashes of its inline scripts. */
  pages: Record<string, { file: string; scriptHashes: string[] }>
}

/** Relative to the built server. It is not public, so Nitro never serves it. */
export const PRERENDERED_DIRECTORY = 'prerendered'
export const PRERENDERED_INDEX = 'pages.json'

/**
 * Every deployment setting that ends up in the page. A server with other
 * settings than the build must not send the stored pages.
 */
export function prerenderedSettings(environment: Environment) {
  return JSON.stringify([
    environment.ORIGIN,
    environment.ANALYTICS_ORIGIN,
    environment.ANALYTICS_WEBSITE_ID,
    environment.ERROR_TRACKING_DSN,
  ])
}

/** File extensions by content encoding, the smallest version first. */
const encodings = { br: '.br', gzip: '.gz', identity: '' } as const

type StoredPage = {
  scriptHashes: string[]
  bodies: Record<keyof typeof encodings, Buffer<ArrayBuffer>>
}

function readPrerenderedPages() {
  // Nitro sets this to the address of the built server's entry file.
  const { __nitro_main__: entry } = globalThis as { __nitro_main__?: string }
  if (!entry?.startsWith('file:')) return null
  const directory = join(dirname(fileURLToPath(entry)), PRERENDERED_DIRECTORY)
  const index = join(directory, PRERENDERED_INDEX)
  // A build without a public address has no prerendered pages.
  if (!existsSync(index)) return null
  const { settings, pages } = JSON.parse(
    readFileSync(index, 'utf8'),
  ) as PrerenderedPages
  return {
    settings,
    pages: new Map(
      Object.entries(pages).map(([path, { file, scriptHashes }]) => {
        const read = (extension: string) =>
          readFileSync(join(directory, file + extension))
        const page: StoredPage = {
          scriptHashes,
          bodies: {
            br: read(encodings.br),
            gzip: read(encodings.gzip),
            identity: read(encodings.identity),
          },
        }
        return [path, page]
      }),
    ),
  }
}

let prerendered: ReturnType<typeof readPrerenderedPages> | undefined

function acceptedEncoding(header: string | null) {
  const accepted = (header ?? '')
    .toLowerCase()
    .split(',')
    .map((entry) => entry.replaceAll(' ', ''))
    .filter((entry) => !/;q=0(?:\.0*)?$/.test(entry))
    .map((entry) => entry.split(';')[0])
  return accepted.includes('br')
    ? 'br'
    : accepted.includes('gzip')
      ? 'gzip'
      : 'identity'
}

/**
 * The stored page for a request that would be rendered exactly like it, or
 * null for every other request. The security plugin adds the remaining headers.
 */
export function prerenderedResponse(
  request: Request,
  publicUrl: string | undefined,
  environment: Environment,
): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  // The same check as Start's, which refuses other requests.
  const accept = request.headers.get('accept') || '*/*'
  if (!/(?:^|,)\s*(?:\*\/\*|text\/html)/.test(accept)) return null
  if (!resolveDeployment(environment.ORIGIN, publicUrl).publish) return null
  prerendered ??= readPrerenderedPages()
  if (prerendered?.settings !== prerenderedSettings(environment)) return null
  const page = prerendered.pages.get(new URL(request.url).pathname)
  if (!page) return null

  const encoding = acceptedEncoding(request.headers.get('accept-encoding'))
  const body = page.bodies[encoding]
  const policy = contentSecurityPolicy({
    scriptHashes: page.scriptHashes,
    ...deploymentCspOrigins(environment),
  })
  // The policy belongs to the page: a browser must not keep an outdated one.
  const etag = `"${createHash('sha256').update(policy).update(body).digest('base64url')}"`
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': policy,
    // Browsers may store the page, but must ask whether it is still current.
    'Cache-Control': 'private, no-cache',
    ETag: etag,
    Vary: 'Accept-Encoding',
  })
  const known = (request.headers.get('if-none-match') ?? '')
    .split(',')
    .map((entry) => entry.trim().replace(/^W\//, ''))
  if (known.includes(etag)) return new Response(null, { status: 304, headers })
  if (encoding !== 'identity') headers.set('Content-Encoding', encoding)
  headers.set('Content-Length', String(body.length))
  return new Response(request.method === 'HEAD' ? null : body, { headers })
}
