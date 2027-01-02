import type * as ErrorTrackingModule from './error-tracking'
import type { DeploymentContext } from './deployment-policy'

type ErrorTracking = typeof ErrorTrackingModule

let started: Promise<ErrorTracking | null> | undefined

/** Previews, staging and foreign origins never report. */
function publishedPolicy(context: DeploymentContext) {
  return context.visibilityPolicy?.publish
    ? (context.errorTrackingPolicy ?? null)
    : null
}

/** Loads the error tracker's code without starting it. */
export function preloadErrorReporting(context: DeploymentContext) {
  if (publishedPolicy(context)) void import('./error-tracking').catch(() => {})
}

/**
 * Starts the error tracker once per page load. The Application waits for it
 * before its first render, so that errors there are caught. The Landing Page
 * never calls it: its errors go unreported.
 */
export async function startErrorReporting(context: DeploymentContext) {
  const policy = publishedPolicy(context)
  if (!policy) return
  started ??= import('./error-tracking').then(
    (tracking) => {
      tracking.initErrorTracking(policy)
      return tracking
    },
    (error: unknown) => {
      // Unreported errors must not keep the Owner from working.
      console.warn('The error tracker could not be loaded.', error)
      started = undefined
      return null
    },
  )
  await started
}

/**
 * Report a handled error, for example one caught by a route's error page.
 * Does nothing unless the Application has started the error tracker.
 */
export function reportError(error: unknown) {
  void started?.then((tracking) => tracking?.captureError(error))
}
