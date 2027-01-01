import { errorTrackingOrigin } from './deployment-policy.ts'

/**
 * The deployment-configured third-party origins of the CSP: the analytics
 * collector (script load plus collect endpoint) and the error tracker (event
 * ingestion endpoint only). Both come straight from validated environment.
 */
export function deploymentCspOrigins(environment: {
  ANALYTICS_ORIGIN?: string | undefined
  ERROR_TRACKING_DSN?: string | undefined
}) {
  return {
    collectorOrigin: environment.ANALYTICS_ORIGIN,
    trackerOrigin: errorTrackingOrigin(environment.ERROR_TRACKING_DSN),
  }
}

/**
 * Repository-owned HTTP policy. Development tooling never uses this CSP.
 * An optional analytics collector origin is allowed for script loading and
 * its collect endpoint only; an optional error tracker origin is allowed for
 * its event-ingestion endpoint only (connect-src, the SDK itself is bundled).
 * Every other directive stays same-origin.
 */
export function contentSecurityPolicy(options?: {
  nonce?: string
  /**
   * SHA-256 hashes (Base64) of a stored document's own inline scripts. A nonce
   * must be new for every response, so a stored document cannot use one.
   */
  scriptHashes?: readonly string[]
  collectorOrigin?: string
  trackerOrigin?: string
  /** WebAssembly compilation, not JavaScript eval; for the database worker only. */
  webAssembly?: boolean
}) {
  const authorization = options?.nonce ? ` 'nonce-${options.nonce}'` : ''
  const hashes = (options?.scriptHashes ?? [])
    .map((hash) => ` 'sha256-${hash}'`)
    .join('')
  const collector = options?.collectorOrigin
    ? ` ${options.collectorOrigin}`
    : ''
  const webAssembly = options?.webAssembly ? " 'wasm-unsafe-eval'" : ''
  const tracker = options?.trackerOrigin ? ` ${options.trackerOrigin}` : ''

  return [
    "default-src 'self'",
    `script-src 'self'${authorization}${hashes}${webAssembly}${collector}`,
    `style-src 'self'${authorization}`,
    `style-src-elem 'self'${authorization}`,
    // Base UI positioning, React styles and the theme's color-scheme require
    // attributes. This exception cannot authorize scripts or style elements.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    `connect-src 'self'${collector}${tracker}`,
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/** A worker is governed by its own response's CSP, so documents stay strict. */
export function isDatabaseWorker(pathname: string) {
  return /^\/assets\/database\.worker-[\w-]+\.js$/.test(pathname)
}

const hstsDurations: Record<string, number> = {
  'one-day': 86_400,
  'one-week': 604_800,
  'one-year': 31_536_000,
  reset: 0,
}

export function securityHeaders(
  publicRequestUrl: string | undefined,
  stage: string | undefined,
) {
  const headers = new Headers({
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })
  const duration =
    stage !== undefined && Object.hasOwn(hstsDurations, stage)
      ? hstsDurations[stage]
      : undefined
  if (publicRequestUrl?.startsWith('https://') && duration !== undefined) {
    headers.set('Strict-Transport-Security', `max-age=${duration}`)
  }
  return headers
}
