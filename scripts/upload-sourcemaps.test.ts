import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import {
  BUGSINK_ORG_PLACEHOLDER,
  findSourcemaps,
  injectArgs,
  injectStep,
  planSourcemapUpload,
  removeSourcemaps,
  resolveTrackerConfig,
  uploadArgs,
  uploadEnv,
  uploadStep,
} from './upload-sourcemaps.ts'
import type { Run, StepLog } from './upload-sourcemaps.ts'

const DSN = 'https://publickey@bugsink.example.com/42'

test('no DSN means no tracker work at all', () => {
  expect(resolveTrackerConfig({}, '1.1.1')).toBeNull()
  expect(resolveTrackerConfig({ ERROR_TRACKING_DSN: '' }, '1.1.1')).toBeNull()
  expect(planSourcemapUpload({}, '1.1.1')).toBeNull()
})

test('a malformed DSN fails closed instead of silently skipping', () => {
  expect(() =>
    resolveTrackerConfig({ ERROR_TRACKING_DSN: 'http://key@host/1' }, '1.1.1'),
  ).toThrow(/ERROR_TRACKING_DSN/)
})

test('a valid DSN yields the tracker URL, project ID and build-identity release', () => {
  const commit = 'a'.repeat(40)
  const tracker = resolveTrackerConfig(
    {
      ERROR_TRACKING_DSN: DSN,
      RELEASE_BUILD: 'true',
      RELEASE_COMMIT: commit,
    },
    '1.1.1',
  )
  expect(tracker).toEqual({
    dsn: DSN,
    trackerUrl: 'https://bugsink.example.com',
    projectId: '42',
    release: `1.1.1@${commit}`,
  })
  // Without a release commit the release is the bare version, matching the
  // SDK's `__BUILD_IDENTITY__` tag.
  expect(
    resolveTrackerConfig({ ERROR_TRACKING_DSN: DSN }, '1.1.1')?.release,
  ).toBe('1.1.1')
  // A release build without a full commit SHA is rejected, like the app build.
  expect(() =>
    resolveTrackerConfig(
      { ERROR_TRACKING_DSN: DSN, RELEASE_BUILD: 'true' },
      '1.1.1',
    ),
  ).toThrow(/RELEASE_COMMIT/)
})

test('a configured tracker without an upload token is a hard error', () => {
  expect(() =>
    planSourcemapUpload({ ERROR_TRACKING_DSN: DSN }, '1.1.1'),
  ).toThrow(/ERROR_TRACKING_AUTH_TOKEN/)
  const plan = planSourcemapUpload(
    { ERROR_TRACKING_DSN: DSN, ERROR_TRACKING_AUTH_TOKEN: 'tok' },
    '1.1.1',
  )
  if (!plan) throw new Error('expected an upload plan')
  expect(plan.authToken).toBe('tok')
})

test('sentry-cli is invoked with the debug-ID flow, no release flag', () => {
  expect(injectArgs('/out/assets')).toEqual([
    'sourcemaps',
    'inject',
    '/out/assets',
  ])
  // Exact argv: matching is by injected debug ID, so no --release is passed
  // (Bugsink does not implement the release-management API).
  expect(uploadArgs('/out/assets')).toEqual([
    'sourcemaps',
    'upload',
    '/out/assets',
  ])
  const plan = planSourcemapUpload(
    { ERROR_TRACKING_DSN: DSN, ERROR_TRACKING_AUTH_TOKEN: 'tok' },
    '1.1.1',
  )
  if (!plan) throw new Error('expected an upload plan')
  expect(uploadEnv(plan)).toEqual({
    SENTRY_URL: 'https://bugsink.example.com',
    SENTRY_AUTH_TOKEN: 'tok',
    SENTRY_PROJECT: '42',
    // Bugsink has no organization object; the CLI only needs a placeholder.
    SENTRY_ORG: BUGSINK_ORG_PLACEHOLDER,
  })
})

const tempDirs: string[] = []
afterEach(() => {
  for (const dir of tempDirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'upload-sourcemaps-'))
  tempDirs.push(dir)
  return dir
}

test('sourcemap discovery is recursive and removal deletes every .map', () => {
  const root = tempDir()
  mkdirSync(join(root, 'public/assets'), { recursive: true })
  mkdirSync(join(root, 'server'), { recursive: true })
  writeFileSync(join(root, 'public/assets/app.js'), 'x')
  writeFileSync(join(root, 'public/assets/app.js.map'), '{}')
  writeFileSync(join(root, 'server/index.mjs.map'), '{}')
  expect(findSourcemaps(root)).toEqual(
    [
      join(root, 'public/assets/app.js.map'),
      join(root, 'server/index.mjs.map'),
    ].sort(),
  )
  expect(removeSourcemaps(root)).toHaveLength(2)
  expect(findSourcemaps(root)).toEqual([])
  expect(existsSync(join(root, 'public/assets/app.js'))).toBe(true)
})

function recorder() {
  const calls: Array<{ args: string[]; env: Record<string, string> }> = []
  const logs: string[] = []
  const run: Run = (args, env) => {
    calls.push({ args, env })
  }
  const log: StepLog = (message) => {
    logs.push(message)
  }
  return { calls, logs, run, log }
}

test('inject runs sentry-cli locally only when a tracker is configured', () => {
  const { calls, logs, run, log } = recorder()
  injectStep({ env: {}, cwd: '/repo', run, log })
  expect(calls).toEqual([])
  expect(logs.join('\n')).toMatch(/skipping/)
  injectStep({ env: { ERROR_TRACKING_DSN: DSN }, cwd: '/repo', run, log })
  expect(calls).toEqual([
    { args: ['sourcemaps', 'inject', '/repo/.output/public/assets'], env: {} },
  ])
})

test('upload uploads with the tracker env, then strips every map from .output', () => {
  const root = tempDir()
  const assets = join(root, '.output/public/assets')
  mkdirSync(assets, { recursive: true })
  mkdirSync(join(root, '.output/server'), { recursive: true })
  writeFileSync(join(assets, 'app.js'), 'x')
  writeFileSync(join(assets, 'app.js.map'), '{}')
  writeFileSync(join(root, '.output/server/index.mjs.map'), '{}')
  const { calls, run, log } = recorder()
  uploadStep({
    env: { ERROR_TRACKING_DSN: DSN, ERROR_TRACKING_AUTH_TOKEN: 'tok' },
    cwd: root,
    run,
    log,
  })
  expect(calls).toEqual([
    {
      args: ['sourcemaps', 'upload', assets],
      env: {
        SENTRY_URL: 'https://bugsink.example.com',
        SENTRY_AUTH_TOKEN: 'tok',
        SENTRY_PROJECT: '42',
        SENTRY_ORG: BUGSINK_ORG_PLACEHOLDER,
      },
    },
  ])
  expect(findSourcemaps(join(root, '.output'))).toEqual([])
  expect(existsSync(join(assets, 'app.js'))).toBe(true)
})

test('upload without a configured tracker skips the CLI but still strips maps', () => {
  const root = tempDir()
  const assets = join(root, '.output/public/assets')
  mkdirSync(assets, { recursive: true })
  writeFileSync(join(assets, 'app.js.map'), '{}')
  const { calls, logs, run, log } = recorder()
  uploadStep({ env: {}, cwd: root, run, log })
  expect(calls).toEqual([])
  expect(logs.join('\n')).toMatch(/skipping/)
  expect(findSourcemaps(join(root, '.output'))).toEqual([])
})

test('upload fails closed before any CLI call when the token is missing', () => {
  const root = tempDir()
  const failingRun: Run = () => {
    throw new Error('sentry-cli must not run')
  }
  expect(() =>
    uploadStep({
      env: { ERROR_TRACKING_DSN: DSN },
      cwd: root,
      run: failingRun,
      log: () => {},
    }),
  ).toThrow(/ERROR_TRACKING_AUTH_TOKEN/)
})
