export type DeploymentPolicy = {
  canonicalOrigin: string | null
  publish: boolean
}

/** Optional Umami collector configuration for a published deployment. */
export type AnalyticsPolicy = {
  /** Validated bare HTTPS origin of the collector; the tracker script source. */
  collectorOrigin: string
  /** Umami website ID the tracker reports to. */
  websiteId: string
  /** Host of the canonical public origin; the tracker may only send from here. */
  siteHost: string
}

/** Optional error tracker configuration for a canonical deployment. */
export type ErrorTrackingPolicy = {
  /** Validated Sentry-compatible DSN events are reported to; public by design. */
  dsn: string
  /** Bare HTTPS origin of the error tracker; the only host CSP allows events to. */
  trackerOrigin: string
}

/** Absent only while a client router waits for its server hydration payload. */
export type DeploymentContext = {
  visibilityPolicy?: DeploymentPolicy
  analyticsPolicy?: AnalyticsPolicy | null
  errorTrackingPolicy?: ErrorTrackingPolicy | null
}

export function requireDeploymentPolicy(context: DeploymentContext) {
  if (!context.visibilityPolicy) {
    throw new Error('Deployment visibility policy is unavailable')
  }
  return context.visibilityPolicy
}

function httpUrl(value: string | undefined) {
  try {
    const url = new URL(value ?? '')
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null
    return url
  } catch {
    return null
  }
}

/**
 * Bare HTTPS origin only: the analytics collector is always a public HTTPS
 * host. Acceptance mirrors the canonical ORIGIN check, including rejection of
 * whitespace and empty `?`/`#` delimiters on the raw value.
 */
export function bareHttpsOrigin(value: string | undefined) {
  const url = httpUrl(value)
  const bare =
    url &&
    /^https:\/\/[^\s\\/?#]+\/?$/i.test(value ?? '') &&
    url.pathname === '/' &&
    !url.search &&
    !url.hash
  return bare ? url.origin : null
}

/** Pure build/server policy: never depends on generated locale code or a request's language. */
export function resolveDeployment(
  origin: string | undefined,
  requestOrigin: string | undefined,
): DeploymentPolicy {
  const configured = httpUrl(origin)
  const canonicalOrigin =
    configured &&
    /^https?:\/\/[^\s\\/?#]+\/?$/i.test(origin ?? '') &&
    configured.pathname === '/' &&
    !configured.search &&
    !configured.hash
      ? configured.origin
      : null
  return {
    canonicalOrigin,
    publish:
      canonicalOrigin !== null &&
      canonicalOrigin === httpUrl(requestOrigin)?.origin,
  }
}

/** The always-paired collector inputs from validated deployment configuration. */
export type AnalyticsInputs = {
  collectorOrigin: string | undefined
  websiteId: string | undefined
}

/**
 * Pure analytics policy: configured collector inputs plus a canonical public
 * origin. Unconfigured or unpublished deployments get no tracker at all.
 */
export function resolveAnalyticsPolicy(
  deployment: DeploymentPolicy,
  inputs: AnalyticsInputs,
): AnalyticsPolicy | null {
  const { collectorOrigin, websiteId } = inputs
  if (!collectorOrigin || !websiteId || deployment.canonicalOrigin === null)
    return null
  return {
    collectorOrigin,
    websiteId,
    siteHost: new URL(deployment.canonicalOrigin).host,
  }
}

/**
 * Parse a Sentry-compatible DSN (`https://<key>@<host>/<project ID>`) into its
 * normalized form, origin and numeric project ID. Returns null for anything
 * else: non-HTTPS, a password next to the public key, paths beyond the project
 * ID, queries, fragments, or whitespace. The key is a public identifier, never
 * a secret.
 */
export function parseErrorTrackingDsn(
  value: string | undefined,
): { dsn: string; origin: string; projectId: string } | null {
  if (!value || !/^https:\/\/[^@\s/?#]+@[^/\s/?#]+\/\d+$/.test(value))
    return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  const projectId = url.pathname.slice(1)
  if (url.password || !/^\d+$/.test(projectId)) return null
  return {
    dsn: `https://${url.username}@${url.host}/${projectId}`,
    origin: url.origin,
    projectId,
  }
}

/** Bare HTTPS origin of an error-tracking DSN for the CSP; undefined when absent or malformed. */
export function errorTrackingOrigin(dsn: string | undefined) {
  return parseErrorTrackingDsn(dsn)?.origin
}

/** The configured DSN inputs from validated deployment configuration. */
export type ErrorTrackingInputs = {
  dsn: string | undefined
}

/**
 * Pure error-tracking policy: a validated DSN plus a canonical public origin.
 * Unconfigured or origin-less deployments get no tracker at all; the published
 * gate is applied where the tracker initializes, like the analytics head.
 */
export function resolveErrorTrackingPolicy(
  deployment: DeploymentPolicy,
  inputs: ErrorTrackingInputs,
): ErrorTrackingPolicy | null {
  const parsed = parseErrorTrackingDsn(inputs.dsn)
  if (!parsed || deployment.canonicalOrigin === null) return null
  return { dsn: parsed.dsn, trackerOrigin: parsed.origin }
}

type HeadScript = React.JSX.IntrinsicElements['script']
type HeadLink = React.JSX.IntrinsicElements['link']

/**
 * Tracker head entries render only for a configured deployment whose request
 * publishes: previews and foreign origins never receive the script tag.
 */
export function analyticsHead(context: DeploymentContext | undefined): {
  scripts: HeadScript[]
  links: HeadLink[]
} {
  const policy = context?.analyticsPolicy
  if (!policy || context.visibilityPolicy?.publish !== true)
    return { scripts: [], links: [] }
  // data-* attributes are spread so the script props keep the router head type.
  const dataAttributes: Record<string, string> = {
    'data-website-id': policy.websiteId,
    'data-domains': policy.siteHost,
  }
  return {
    scripts: [
      {
        defer: true,
        src: `${policy.collectorOrigin}/script.js`,
        ...dataAttributes,
      },
    ],
    links: [{ rel: 'preconnect', href: policy.collectorOrigin }],
  }
}
