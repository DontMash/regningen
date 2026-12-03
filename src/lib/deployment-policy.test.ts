import { describe, expect, it } from 'vitest'
import {
  analyticsHead,
  resolveAnalyticsPolicy,
  resolveDeployment,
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
