import { describe, expect, it } from 'vitest'
import {
  contentSecurityPolicy,
  deploymentCspOrigins,
  isDatabaseWorker,
  securityHeaders,
} from './security-policy'

describe('content security policy', () => {
  it('keeps the strict same-origin policy when no analytics collector is configured', () => {
    expect(contentSecurityPolicy({ nonce: 'nonce-abc' })).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'nonce-nonce-abc'",
        "style-src 'self' 'nonce-nonce-abc'",
        "style-src-elem 'self' 'nonce-nonce-abc'",
        "style-src-attr 'unsafe-inline'",
        "img-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
      ].join('; '),
    )
  })

  it('authorizes only the listed inline scripts of a stored document, without a nonce', () => {
    const csp = contentSecurityPolicy({ scriptHashes: ['first=', 'second='] })
    expect(csp).toContain("script-src 'self' 'sha256-first=' 'sha256-second=';")
    expect(csp).toContain("style-src 'self';")
    expect(csp).toContain("style-src-elem 'self';")
    expect(csp).not.toMatch(/nonce-|script-src[^;]*unsafe-inline/)
  })

  it('allows exactly the configured collector origin for scripts and connections only', () => {
    const collector = 'https://analytics.example.com'
    const csp = contentSecurityPolicy({
      nonce: 'nonce-abc',
      collectorOrigin: collector,
    })
    expect(csp).toContain(`script-src 'self' 'nonce-nonce-abc' ${collector}`)
    expect(csp).toContain(`connect-src 'self' ${collector}`)
    expect(csp).not.toMatch(
      /unsafe-eval|script-src[^;]*unsafe-inline|report-uri|report-to|localhost|ws:/,
    )
    // Every other directive stays same-origin.
    for (const directive of csp.split('; ')) {
      if (
        directive.startsWith('script-src ') ||
        directive.startsWith('connect-src ')
      )
        continue
      expect(directive).not.toContain(collector)
    }
  })

  it('adds the collector to the nonceless fallback policy for non-document responses', () => {
    const collector = 'https://analytics.example.com'
    const csp = contentSecurityPolicy({ collectorOrigin: collector })
    expect(csp).toContain(`script-src 'self' ${collector}`)
    expect(csp).toContain(`connect-src 'self' ${collector}`)
    expect(csp).not.toContain('nonce-')
  })

  it('allows exactly the configured error tracker origin for connections only', () => {
    const tracker = 'https://bugsink.example.com'
    const csp = contentSecurityPolicy({
      nonce: 'nonce-abc',
      trackerOrigin: tracker,
    })
    expect(csp).toContain(`connect-src 'self' ${tracker}`)
    // The SDK is bundled: script-src and every other directive stay same-origin.
    expect(csp).toContain(`script-src 'self' 'nonce-nonce-abc'`)
    for (const directive of csp.split('; ')) {
      if (directive.startsWith('connect-src ')) continue
      expect(directive).not.toContain(tracker)
    }
    expect(csp).not.toMatch(/unsafe-eval|report-uri|report-to/)
  })

  it('combines the analytics collector and error tracker origins in connect-src only', () => {
    const collector = 'https://analytics.example.com'
    const tracker = 'https://bugsink.example.com'
    const csp = contentSecurityPolicy({
      collectorOrigin: collector,
      trackerOrigin: tracker,
    })
    expect(csp).toContain(`script-src 'self' ${collector}`)
    expect(csp).toContain(`connect-src 'self' ${collector} ${tracker}`)
    expect(csp).not.toContain(`script-src 'self' ${collector} ${tracker}`)
  })
})

describe('database worker policy', () => {
  it('lets only the database worker script compile WebAssembly', () => {
    expect(isDatabaseWorker('/assets/database.worker-B1x_9z.js')).toBe(true)
    for (const pathname of [
      '/',
      '/invoice',
      '/sw.js',
      '/assets/index-B1x_9z.js',
      '/assets/database.worker-B1x_9z.js.map',
      '/assets/sqlite3-B1x_9z.wasm',
      '/de/assets/database.worker-B1x_9z.js',
    ])
      expect(isDatabaseWorker(pathname), pathname).toBe(false)

    const worker = contentSecurityPolicy({ webAssembly: true })
    expect(worker).toContain("script-src 'self' 'wasm-unsafe-eval'")
    expect(worker).not.toContain("'unsafe-eval'")
    expect(contentSecurityPolicy()).not.toContain('wasm-unsafe-eval')
  })
})

describe('security headers', () => {
  it('omits HSTS without established public HTTPS', () => {
    const headers = securityHeaders('http://example.com', 'one-year')
    expect(headers.get('Strict-Transport-Security')).toBeNull()
    expect(headers.get('Referrer-Policy')).toBe('no-referrer')
  })
})

describe('deployment CSP origins', () => {
  it('maps validated deployment inputs to the collector and tracker origins', () => {
    expect(
      deploymentCspOrigins({
        ANALYTICS_ORIGIN: 'https://analytics.example.com',
        ERROR_TRACKING_DSN: 'https://key@bugsink.example.com/1',
      }),
    ).toEqual({
      collectorOrigin: 'https://analytics.example.com',
      trackerOrigin: 'https://bugsink.example.com',
    })
    expect(deploymentCspOrigins({})).toEqual({
      collectorOrigin: undefined,
      trackerOrigin: undefined,
    })
  })
})
