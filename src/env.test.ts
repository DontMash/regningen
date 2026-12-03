import { describe, expect, it } from 'vitest'
import { readEnvironment } from './env'

describe('deployment configuration', () => {
  it('allows unconfigured deployments with private, untrusted and HSTS-off defaults', () => {
    expect(readEnvironment({})).toEqual({
      ORIGIN: undefined,
      TRUST_PROXY: false,
      HSTS_STAGE: 'off',
      ANALYTICS_ORIGIN: undefined,
      ANALYTICS_WEBSITE_ID: undefined,
    })
  })

  it('treats empty inputs as omitted without changing the supplied environment', () => {
    const values = { ORIGIN: '', TRUST_PROXY: '', HSTS_STAGE: '' }
    expect(readEnvironment(values)).toEqual({
      ORIGIN: undefined,
      TRUST_PROXY: false,
      HSTS_STAGE: 'off',
      ANALYTICS_ORIGIN: undefined,
      ANALYTICS_WEBSITE_ID: undefined,
    })
    expect(values).toEqual({ ORIGIN: '', TRUST_PROXY: '', HSTS_STAGE: '' })
  })

  it.each(['http://localhost:3000', 'https://example.com'])(
    'accepts a bare origin: %s',
    (ORIGIN) => {
      expect(readEnvironment({ ORIGIN }).ORIGIN).toBe(ORIGIN)
    },
  )

  it.each(['off', 'one-day', 'one-week', 'one-year', 'reset'])(
    'accepts the explicit HSTS stage %s',
    (HSTS_STAGE) => {
      expect(readEnvironment({ HSTS_STAGE }).HSTS_STAGE).toBe(HSTS_STAGE)
    },
  )

  it.each([
    ['TRUST_PROXY', 'TRUE'],
    ['TRUST_PROXY', '1'],
    ['TRUST_PROXY', 'false '],
    ['TRUST_PROXY', 'invalid'],
    ['HSTS_STAGE', 'OFF'],
    ['HSTS_STAGE', 'toString'],
    ['HSTS_STAGE', 'invalid'],
  ])('rejects an invalid %s setting: %s', (name, value) => {
    expect(() => readEnvironment({ [name]: value })).toThrow(
      new RegExp(`${name}:`),
    )
  })

  it('accepts explicit safe defaults and ignores unrelated framework or scaffold inputs', () => {
    expect(
      readEnvironment({
        TRUST_PROXY: 'false',
        HSTS_STAGE: 'off',
        NITRO_PORT: '4173',
        SERVER_URL: 'unused',
        PUBLIC_APP_TITLE: '',
      }),
    ).toEqual({
      ORIGIN: undefined,
      TRUST_PROXY: false,
      HSTS_STAGE: 'off',
      ANALYTICS_ORIGIN: undefined,
      ANALYTICS_WEBSITE_ID: undefined,
    })
  })

  it('reports the bad setting without disclosing its value or unrelated secrets', () => {
    expect(() =>
      readEnvironment({
        ORIGIN: 'https://user:secret@example.com',
        API_KEY: 'private-key',
      }),
    ).toThrow('ORIGIN: Expected a bare HTTP(S) origin')
    try {
      readEnvironment({
        ORIGIN: 'https://user:secret@example.com',
        API_KEY: 'private-key',
      })
    } catch (error) {
      expect(String(error)).not.toMatch(/secret|private-key/)
    }
  })

  it('normalizes an accepted canonical origin without changing proxy or HSTS policy', () => {
    expect(
      readEnvironment({
        ORIGIN: 'https://EXAMPLE.com:443/',
        TRUST_PROXY: 'true',
        HSTS_STAGE: 'one-week',
      }),
    ).toEqual({
      ORIGIN: 'https://example.com',
      TRUST_PROXY: true,
      HSTS_STAGE: 'one-week',
      ANALYTICS_ORIGIN: undefined,
      ANALYTICS_WEBSITE_ID: undefined,
    })
  })

  it.each([
    'example.com',
    'not a URL',
    'ftp://example.com',
    'https://user:secret@example.com',
    'https://example.com/path',
    'https://example.com/extra/..',
    'https://example.com/?query',
    'https://example.com/?',
    'https://example.com/#fragment',
    'https://example.com/#',
    'https://[invalid',
    ' https://example.com',
    ' ',
  ])('rejects an invalid canonical origin: %s', (ORIGIN) => {
    expect(() => readEnvironment({ ORIGIN })).toThrow(
      /ORIGIN:.*HTTP\(S\) origin/,
    )
  })
})

describe('analytics configuration', () => {
  const collector = 'https://analytics.example.com'
  const websiteId = 'efb36734-44d4-4715-9eaf-4da023a5c7eb'

  it('treats empty analytics inputs as omitted', () => {
    expect(
      readEnvironment({ ANALYTICS_ORIGIN: '', ANALYTICS_WEBSITE_ID: '' }),
    ).toEqual({
      ORIGIN: undefined,
      TRUST_PROXY: false,
      HSTS_STAGE: 'off',
      ANALYTICS_ORIGIN: undefined,
      ANALYTICS_WEBSITE_ID: undefined,
    })
  })

  it('accepts and normalizes a bare HTTPS collector origin with a UUID website ID', () => {
    expect(
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_ORIGIN: 'https://ANALYTICS.example.com:443/',
        ANALYTICS_WEBSITE_ID: websiteId,
      }),
    ).toEqual({
      ORIGIN: 'https://example.com',
      TRUST_PROXY: false,
      HSTS_STAGE: 'off',
      ANALYTICS_ORIGIN: 'https://analytics.example.com',
      ANALYTICS_WEBSITE_ID: websiteId,
    })
  })

  it.each([
    'http://analytics.example.com',
    'analytics.example.com',
    'https://user:secret@analytics.example.com',
    'https://analytics.example.com/path',
    'https://analytics.example.com/?query',
    'https://analytics.example.com/?',
    'https://analytics.example.com/#fragment',
    'https://analytics.example.com/#',
    ' https://analytics.example.com',
    'https://analytics.example.com ',
    ' ',
  ])('rejects a non-HTTPS or non-bare collector origin: %s', (value) => {
    expect(() =>
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_ORIGIN: value,
        ANALYTICS_WEBSITE_ID: websiteId,
      }),
    ).toThrow(/ANALYTICS_ORIGIN:.*HTTPS origin/)
  })

  it('rejects a malformed website ID without disclosing its value', () => {
    const secret = 'not-a-uuid-but-secret'
    expect(() =>
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_ORIGIN: collector,
        ANALYTICS_WEBSITE_ID: secret,
      }),
    ).toThrow(/ANALYTICS_WEBSITE_ID:/)
    try {
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_ORIGIN: collector,
        ANALYTICS_WEBSITE_ID: secret,
      })
    } catch (error) {
      expect(String(error)).not.toContain(secret)
    }
  })

  it('rejects analytics inputs set without each other', () => {
    expect(() =>
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_ORIGIN: collector,
      }),
    ).toThrow(/configured together/)
    expect(() =>
      readEnvironment({
        ORIGIN: 'https://example.com',
        ANALYTICS_WEBSITE_ID: websiteId,
      }),
    ).toThrow(/configured together/)
  })

  it('rejects analytics inputs without a canonical ORIGIN', () => {
    expect(() =>
      readEnvironment({
        ANALYTICS_ORIGIN: collector,
        ANALYTICS_WEBSITE_ID: websiteId,
      }),
    ).toThrow(/require ORIGIN/)
  })
})
