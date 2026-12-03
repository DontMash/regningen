import { createEnv } from '@t3-oss/env-core'
import { z } from './lib/zod.ts'
import {
  bareHttpsOrigin,
  parseErrorTrackingDsn,
  resolveDeployment,
} from './lib/deployment-policy.ts'

/** Validate loaded server/build inputs; this module never loads environment files. */
export function readEnvironment(values: Record<string, string | undefined>) {
  const environment = createEnv({
    server: {
      ORIGIN: z
        .string()
        .transform((value, context) => {
          const origin = resolveDeployment(value, undefined).canonicalOrigin
          if (origin !== null) return origin
          context.addIssue({
            code: 'custom',
            message:
              'Expected a bare HTTP(S) origin without credentials, path, query or fragment.',
          })
          return z.NEVER
        })
        .optional(),
      TRUST_PROXY: z
        .enum(['true', 'false'])
        .default('false')
        .transform((value) => value === 'true'),
      HSTS_STAGE: z
        .enum(['off', 'one-day', 'one-week', 'one-year', 'reset'])
        .default('off'),
      ANALYTICS_ORIGIN: z
        .string()
        .transform((value, context) => {
          const origin = bareHttpsOrigin(value)
          if (origin !== null) return origin
          context.addIssue({
            code: 'custom',
            message:
              'Expected a bare HTTPS origin without credentials, path, query or fragment.',
          })
          return z.NEVER
        })
        .optional(),
      ANALYTICS_WEBSITE_ID: z.uuid().optional(),
      ERROR_TRACKING_DSN: z
        .string()
        .transform((value, context) => {
          const parsed = parseErrorTrackingDsn(value)
          if (parsed === null) {
            context.addIssue({
              code: 'custom',
              message:
                'Expected a Sentry-compatible HTTPS DSN like https://<key>@<host>/<project ID>.',
            })
            return z.NEVER
          }
          return parsed.dsn
        })
        .optional(),
    },
    runtimeEnv: { ...values },
    isServer: true,
    emptyStringAsUndefined: true,
    onValidationError(issues) {
      throw new Error(
        `Invalid deployment configuration: ${issues
          .map((issue) => `${issue.path?.join('.')}: ${issue.message}`)
          .join('; ')}`,
      )
    },
  })
  // The tracker only renders for a published deployment, so a collector without
  // a canonical origin could never run; both inputs are always set together.
  const { ANALYTICS_ORIGIN, ANALYTICS_WEBSITE_ID } = environment
  if (
    (ANALYTICS_ORIGIN === undefined) !==
    (ANALYTICS_WEBSITE_ID === undefined)
  ) {
    throw new Error(
      'Invalid deployment configuration: ANALYTICS_ORIGIN and ANALYTICS_WEBSITE_ID must be configured together.',
    )
  }
  if (ANALYTICS_ORIGIN !== undefined && environment.ORIGIN === undefined) {
    throw new Error(
      'Invalid deployment configuration: ANALYTICS_ORIGIN and ANALYTICS_WEBSITE_ID require ORIGIN.',
    )
  }
  // The error tracker only initializes for a published deployment, so a DSN
  // without a canonical origin could never run; the input requires ORIGIN.
  if (
    environment.ERROR_TRACKING_DSN !== undefined &&
    environment.ORIGIN === undefined
  ) {
    throw new Error(
      'Invalid deployment configuration: ERROR_TRACKING_DSN requires ORIGIN.',
    )
  }
  return environment
}
