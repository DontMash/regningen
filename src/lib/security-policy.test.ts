import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy, securityHeaders } from './security-policy'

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
})

describe('security headers', () => {
  it('omits HSTS without established public HTTPS', () => {
    const headers = securityHeaders('http://example.com', 'one-year')
    expect(headers.get('Strict-Transport-Security')).toBeNull()
    expect(headers.get('Referrer-Policy')).toBe('no-referrer')
  })
})
