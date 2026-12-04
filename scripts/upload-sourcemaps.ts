import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveBuildIdentity } from '../src/lib/build-identity.ts'
import { parseErrorTrackingDsn } from '../src/lib/deployment-policy.ts'
import packageManifest from '../package.json' with { type: 'json' }

/**
 * Release CI sourcemap upload for the optional error tracker (Bugsink).
 *
 * `inject` runs right after `pnpm build` and stamps debug IDs into the client
 * bundles; `upload` runs after the tests, uploads the maps to the tracker, and
 * strips every `*.map` from `.output` so the packaged image ships none. Matching
 * on the tracker is by debug ID, so no `--release` flag is passed (Bugsink does
 * not implement the release-management API); the SDK already tags events with
 * the build identity `version@commit`.
 *
 * The tracker upload token is a CI-only secret. It is never a deployment input,
 * never a Docker build argument, and never reaches the browser.
 */

export type SourcemapInputs = {
  ERROR_TRACKING_DSN?: string | undefined
  ERROR_TRACKING_AUTH_TOKEN?: string | undefined
  RELEASE_BUILD?: string | undefined
  RELEASE_COMMIT?: string | undefined
}

export type TrackerConfig = {
  dsn: string
  trackerUrl: string
  projectId: string
  release: string
}

export type SourcemapUploadPlan = TrackerConfig & { authToken: string }

export type Run = (args: string[], env: Record<string, string>) => void
export type StepLog = (message: string) => void
export type StepDeps = {
  env: SourcemapInputs
  cwd: string
  run: Run
  log: StepLog
}

/** Bugsink has no organization object; the CLI only needs a placeholder slug. */
export const BUGSINK_ORG_PLACEHOLDER = 'bugsinkhasnoorgs'

/**
 * Resolve the configured tracker. Returns null when no DSN is configured;
 * throws on a malformed DSN or an invalid release commit, failing closed.
 */
export function resolveTrackerConfig(
  inputs: SourcemapInputs,
  version: string,
): TrackerConfig | null {
  const dsn = inputs.ERROR_TRACKING_DSN
  if (!dsn) return null
  const parsed = parseErrorTrackingDsn(dsn)
  if (!parsed) {
    throw new Error(
      `ERROR_TRACKING_DSN is not a Sentry-compatible HTTPS DSN like https://<key>@<host>/<project ID>: ${dsn}`,
    )
  }
  const identity = resolveBuildIdentity(version, inputs)
  return {
    dsn: parsed.dsn,
    trackerUrl: parsed.origin,
    projectId: parsed.projectId,
    release:
      identity.commit === null
        ? identity.version
        : `${identity.version}@${identity.commit}`,
  }
}

/**
 * Plan the upload. A configured tracker without an upload token is a hard
 * error: the release must not silently ship without symbolication.
 */
export function planSourcemapUpload(
  inputs: SourcemapInputs,
  version: string,
): SourcemapUploadPlan | null {
  const tracker = resolveTrackerConfig(inputs, version)
  if (!tracker) return null
  const authToken = inputs.ERROR_TRACKING_AUTH_TOKEN
  if (!authToken) {
    throw new Error(
      'ERROR_TRACKING_DSN is set but ERROR_TRACKING_AUTH_TOKEN is empty: store a project-bound tracker token with the debug-files:upload capability as the ERROR_TRACKING_AUTH_TOKEN Actions secret',
    )
  }
  return { ...tracker, authToken }
}

export function injectArgs(assetsDirectory: string): string[] {
  return ['sourcemaps', 'inject', assetsDirectory]
}

export function uploadArgs(assetsDirectory: string): string[] {
  return ['sourcemaps', 'upload', assetsDirectory]
}

export function uploadEnv(plan: SourcemapUploadPlan): Record<string, string> {
  return {
    SENTRY_URL: plan.trackerUrl,
    SENTRY_AUTH_TOKEN: plan.authToken,
    // The numeric project ID from the DSN; Bugsink ignores it, the CLI requires it.
    SENTRY_PROJECT: plan.projectId,
    SENTRY_ORG: BUGSINK_ORG_PLACEHOLDER,
  }
}

/** Every `*.map` file under a directory, recursively, sorted. */
export function findSourcemaps(directory: string): string[] {
  if (!existsSync(directory)) return []
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(directory, entry.name)
      return entry.isDirectory()
        ? findSourcemaps(path)
        : entry.isFile() && entry.name.endsWith('.map')
          ? [path]
          : []
    })
    .sort()
}

/** Delete every `*.map` under a directory; returns the deleted paths. */
export function removeSourcemaps(directory: string): string[] {
  const maps = findSourcemaps(directory)
  for (const file of maps) rmSync(file)
  return maps
}

function outputDirectories(cwd: string) {
  return {
    outputDir: resolve(cwd, '.output'),
    assetsDir: resolve(cwd, '.output/public/assets'),
  }
}

/** Stamp debug IDs into the built client bundles. Local only; needs no token. */
export function injectStep({ env, cwd, run, log }: StepDeps): void {
  const { assetsDir } = outputDirectories(cwd)
  const tracker = resolveTrackerConfig(env, packageManifest.version)
  if (!tracker) {
    log('ERROR_TRACKING_DSN is not set; skipping sourcemap debug ID injection')
    return
  }
  log(
    `Injecting sourcemap debug IDs into ${assetsDir} (release ${tracker.release})`,
  )
  run(injectArgs(assetsDir), {})
}

/**
 * Upload the client sourcemaps to the tracker, then strip every map from the
 * build output so the packaged artifact contains none. Stripping always runs,
 * also when no tracker is configured.
 */
export function uploadStep({ env, cwd, run, log }: StepDeps): void {
  const { outputDir, assetsDir } = outputDirectories(cwd)
  const plan = planSourcemapUpload(env, packageManifest.version)
  if (plan) {
    log(
      `Uploading client sourcemaps from ${assetsDir} to ${plan.trackerUrl} (release ${plan.release})`,
    )
    run(uploadArgs(assetsDir), uploadEnv(plan))
  } else {
    log('ERROR_TRACKING_DSN is not set; skipping sourcemap upload')
  }
  const removed = removeSourcemaps(outputDir)
  const remaining = findSourcemaps(outputDir)
  if (remaining.length > 0) {
    throw new Error(
      `Failed to remove ${remaining.length} sourcemap file(s) from ${outputDir}, for example ${remaining[0]}`,
    )
  }
  log(
    `Removed ${removed.length} sourcemap file(s) from ${outputDir}; the packaged output contains none`,
  )
}

function sentryCliEntry(): string {
  return fileURLToPath(
    new URL(
      './bin/sentry-cli',
      import.meta.resolve('@sentry/cli/package.json'),
    ),
  )
}

export function cliRun(args: string[], env: Record<string, string>): void {
  const result = spawnSync(process.execPath, [sentryCliEntry(), ...args], {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(
      `sentry-cli ${args.join(' ')} failed with exit code ${result.status ?? 'unknown'}`,
    )
  }
}

async function main(): Promise<void> {
  const [command] = process.argv.slice(2)
  if (command !== 'inject' && command !== 'upload') {
    throw new Error('Usage: node scripts/upload-sourcemaps.ts <inject|upload>')
  }
  const deps: StepDeps = {
    env: process.env,
    cwd: process.cwd(),
    run: cliRun,
    log: (message) => console.log(message),
  }
  if (command === 'inject') injectStep(deps)
  else uploadStep(deps)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main()
}
