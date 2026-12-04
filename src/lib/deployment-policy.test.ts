import { describe, expect, it } from 'vitest'
import {
  analyticsHead,
  errorTrackingOrigin,
  parseErrorTrackingDsn,
  resolveAnalyticsPolicy,
  resolveDeployment,
  resolveErrorTrackingPolicy,
} from './deployment-policy'

const published = resolveDeployment(
  'https://regningen.example:8443',
  'https://regningen.example:8443',
)
const collector = 'https://analytics.example.com'
const websiteId = 'efb36734-44d4-4715-9eaf-4da023a5c7eb'

describe('analytics policy', () => {
  it('is absent when the collector inputs are not both configured', () => {
    expect(
      resolveAnalyticsPolicy(published, {
        collectorOrigin: collector,
        websiteId: undefined,
      }),
    ).toBeNull()
    expect(
      resolveAnalyticsPolicy(published, {
        collectorOrigin: undefined,
        websiteId,
      }),
    ).toBeNull()
    expect(
      resolveAnalyticsPolicy(published, {
        collectorOrigin: undefined,
        websiteId: undefined,
      }),
    ).toBeNull()
  })

  it('is absent without a canonical public origin even when configured', () => {
    const unpublished = resolveDeployment(undefined, 'https://example.com')
    expect(
      resolveAnalyticsPolicy(unpublished, {
        collectorOrigin: collector,
        websiteId,
      }),
    ).toBeNull()
  })

  it('derives the tracker domain restriction from the canonical origin host', () => {
    expect(
      resolveAnalyticsPolicy(published, {
        collectorOrigin: collector,
        websiteId,
      }),
    ).toEqual({
      collectorOrigin: collector,
      websiteId,
      siteHost: 'regningen.example:8443',
    })
  })

  it('renders no head entries without a serialized context', () => {
    expect(analyticsHead(undefined)).toEqual({ scripts: [], links: [] })
  })

  it('renders no head entries when the request is not published', () => {
    const unpublished = resolveDeployment(
      'https://regningen.example',
      'https://preview.example',
    )
    const analyticsPolicy = resolveAnalyticsPolicy(unpublished, {
      collectorOrigin: collector,
      websiteId,
    })
    expect(analyticsPolicy).not.toBeNull()
    expect(
      analyticsHead({ visibilityPolicy: unpublished, analyticsPolicy }),
    ).toEqual({ scripts: [], links: [] })
  })

  it('renders the deferred tracker and a preconnect only for a published configured deployment', () => {
    const analyticsPolicy = resolveAnalyticsPolicy(published, {
      collectorOrigin: collector,
      websiteId,
    })
    const head = analyticsHead({ visibilityPolicy: published, analyticsPolicy })
    expect(head.links).toEqual([{ rel: 'preconnect', href: collector }])
    expect(head.scripts).toHaveLength(1)
    const [script] = head.scripts
    expect(script).toMatchObject({
      defer: true,
      src: `${collector}/script.js`,
      'data-website-id': websiteId,
      'data-domains': 'regningen.example:8443',
    })
  })
})

describe('error tracking policy', () => {
  const dsn = 'https://0123456789abcdef0123456789abcdef@bugsink.example.com/1'

  it('is absent without a configured DSN', () => {
    expect(resolveErrorTrackingPolicy(published, { dsn: undefined })).toBeNull()
  })

  it('is absent without a canonical public origin even when configured', () => {
    const unpublished = resolveDeployment(undefined, 'https://example.com')
    expect(resolveErrorTrackingPolicy(unpublished, { dsn })).toBeNull()
  })

  it('rejects a malformed DSN defensively even when the deployment is canonical', () => {
    expect(
      resolveErrorTrackingPolicy(published, {
        dsn: 'https://bugsink.example.com/1',
      }),
    ).toBeNull()
  })

  it('derives the tracker origin from a validated DSN', () => {
    expect(resolveErrorTrackingPolicy(published, { dsn })).toEqual({
      dsn,
      trackerOrigin: 'https://bugsink.example.com',
    })
  })

  it('derives the CSP origin without a deployment', () => {
    expect(errorTrackingOrigin(dsn)).toBe('https://bugsink.example.com')
    expect(errorTrackingOrigin('https://key@bugsink.example.com:8443/2')).toBe(
      'https://bugsink.example.com:8443',
    )
    expect(errorTrackingOrigin(undefined)).toBeUndefined()
    expect(errorTrackingOrigin('not-a-dsn')).toBeUndefined()
  })

  it('exposes the numeric project ID for CI sourcemap upload', () => {
    expect(parseErrorTrackingDsn(dsn)).toEqual({
      dsn,
      origin: 'https://bugsink.example.com',
      projectId: '1',
    })
    expect(
      parseErrorTrackingDsn('https://key@bugsink.example.com:8443/2')
        ?.projectId,
    ).toBe('2')
    expect(parseErrorTrackingDsn('not-a-dsn')).toBeNull()
  })
})
