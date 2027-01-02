import { beforeEach, expect, it, vi } from 'vitest'
import type { DeploymentContext } from './deployment-policy'

const tracking = vi.hoisted(() => ({
  initErrorTracking: vi.fn(),
  captureError: vi.fn(),
}))
// The tracker's SDK is the boundary: tests must not contact a service.
vi.mock('./error-tracking', () => tracking)

const policy = {
  dsn: 'https://key@tracker.example.invalid/1',
  trackerOrigin: 'https://tracker.example.invalid',
}

function deployment(publish: boolean): DeploymentContext {
  return {
    visibilityPolicy: { canonicalOrigin: 'https://regningen.example', publish },
    errorTrackingPolicy: policy,
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
})

it('starts once for a published deployment and then reports errors', async () => {
  const { reportError, startErrorReporting } = await import('./error-reporting')
  const error = new Error('handled')
  reportError(error)
  await startErrorReporting(deployment(true))
  await startErrorReporting(deployment(true))
  expect(tracking.initErrorTracking).toHaveBeenCalledExactlyOnceWith(policy)
  expect(tracking.captureError).not.toHaveBeenCalled()

  reportError(error)
  await vi.waitFor(() =>
    expect(tracking.captureError).toHaveBeenCalledExactlyOnceWith(error),
  )
})

it.each([
  ['an unpublished deployment', deployment(false)],
  [
    'a deployment without a tracker',
    { ...deployment(true), errorTrackingPolicy: null },
  ],
])('never starts for %s', async (_case, context) => {
  const { startErrorReporting } = await import('./error-reporting')
  await startErrorReporting(context)
  expect(tracking.initErrorTracking).not.toHaveBeenCalled()
})
