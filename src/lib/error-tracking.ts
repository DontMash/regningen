import * as Sentry from '@sentry/react'
import type { BuildIdentity } from './build-identity'
import type { ErrorTrackingPolicy } from './deployment-policy'
import { isLandingPage } from './app-entry'

// Vite replaces this with a literal in the artifact, never a runtime env lookup.
declare const __BUILD_IDENTITY__: BuildIdentity

/**
 * Breadcrumb categories that can carry UI text or console output from an
 * invoicing screen; they are never reported.
 */
function carriesUiText(category: string | undefined) {
  return (
    category === 'dom' ||
    category === 'console' ||
    (category !== undefined && category.startsWith('ui'))
  )
}

/**
 * Drop request credentials and any user identity from an outgoing event. The
 * Landing Page reports nothing, also if this tab was in the Application before.
 */
function scrubEvent(event: Sentry.ErrorEvent): Sentry.ErrorEvent | null {
  if (isLandingPage(window.location.pathname)) return null
  if (event.request) {
    delete event.request.cookies
    delete event.request.headers
  }
  delete event.user
  return event
}

/**
 * Initialize the browser error tracker. Only called on the client of a
 * published deployment, so preview and foreign-origin requests never report.
 * Privacy posture: no PII or request credentials, no performance tracing, no
 * session replay, and no breadcrumbs that could contain invoice data.
 */
export function initErrorTracking(policy: ErrorTrackingPolicy): void {
  const { version, commit } = __BUILD_IDENTITY__
  Sentry.init({
    dsn: policy.dsn,
    release: commit === null ? version : `${version}@${commit}`,
    // No user identity, cookies, HTTP headers, bodies or URL query parameters:
    // an invoicing screen can hold business and recipient data.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    integrations: (defaults) =>
      defaults.filter(
        (integration) =>
          integration.name !== 'Replay' && integration.name !== 'ReplayCanvas',
      ),
    beforeBreadcrumb: (breadcrumb) =>
      carriesUiText(breadcrumb.category) ? null : breadcrumb,
    beforeSend: scrubEvent,
  })
}

/**
 * Report a handled error, for example one caught by a route error boundary,
 * which the SDK's global handlers never see. A no-op before initialization.
 */
export function captureError(error: unknown): void {
  Sentry.captureException(error)
}
