import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { captureError, initErrorTracking } from './error-tracking'

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
}))
vi.mock('@sentry/react', () => sentry)

const policy = {
  dsn: 'https://0123456789abcdef0123456789abcdef@bugsink.example.com/1',
  trackerOrigin: 'https://bugsink.example.com',
}

type InitOptions = {
  dsn: string
  release: string
  dataCollection: Record<string, unknown>
  tracesSampleRate: number
  replaysSessionSampleRate: number
  replaysOnErrorSampleRate: number
  integrations: (defaults: { name: string }[]) => { name: string }[]
  beforeBreadcrumb: (breadcrumb: {
    category?: string
  }) => { category?: string } | null
  beforeSend: (event: Record<string, unknown>) => Record<string, unknown> | null
}

function initOptions(): InitOptions {
  expect(sentry.init).toHaveBeenCalledTimes(1)
  return sentry.init.mock.calls[0][0] as InitOptions
}

describe('error tracking initialization', () => {
  beforeEach(() => {
    sentry.init.mockClear()
    sentry.captureException.mockClear()
    vi.stubGlobal('window', { location: { pathname: '/de/rechnung' } })
    ;(globalThis as Record<string, unknown>).__BUILD_IDENTITY__ = {
      version: '1.2.3',
      commit: 'a'.repeat(40),
    }
  })

  afterEach(() => vi.unstubAllGlobals())

  it('initializes with the policy DSN and the build release tag', () => {
    initErrorTracking(policy)
    const options = initOptions()
    expect(options.dsn).toBe(policy.dsn)
    expect(options.release).toBe(`1.2.3@${'a'.repeat(40)}`)
  })

  it('falls back to the bare version when the build has no commit', () => {
    ;(globalThis as Record<string, unknown>).__BUILD_IDENTITY__ = {
      version: '1.2.3',
      commit: null,
    }
    initErrorTracking(policy)
    expect(initOptions().release).toBe('1.2.3')
  })

  it('collects no user identity, cookies, headers, bodies or query params', () => {
    initErrorTracking(policy)
    expect(initOptions().dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    })
  })

  it('sends no performance traces and no session replays', () => {
    initErrorTracking(policy)
    const options = initOptions()
    expect(options.tracesSampleRate).toBe(0)
    expect(options.replaysSessionSampleRate).toBe(0)
    expect(options.replaysOnErrorSampleRate).toBe(0)
  })

  it('removes the replay integrations from whatever the SDK defaults to', () => {
    initErrorTracking(policy)
    const kept = initOptions().integrations([
      { name: 'Replay' },
      { name: 'ReplayCanvas' },
      { name: 'GlobalHandlers' },
      { name: 'Breadcrumbs' },
    ])
    expect(kept.map((integration) => integration.name)).toEqual([
      'GlobalHandlers',
      'Breadcrumbs',
    ])
  })

  it('drops breadcrumbs that can carry UI text or console output', () => {
    initErrorTracking(policy)
    const { beforeBreadcrumb } = initOptions()
    for (const category of ['dom', 'ui.click', 'ui.input', 'console']) {
      expect(beforeBreadcrumb({ category })).toBeNull()
    }
    expect(beforeBreadcrumb({ category: 'navigation' })).toEqual({
      category: 'navigation',
    })
    expect(beforeBreadcrumb({ category: 'fetch' })).toEqual({
      category: 'fetch',
    })
  })

  it('strips cookies, headers and user data from outgoing events', () => {
    initErrorTracking(policy)
    const { beforeSend } = initOptions()
    const event = {
      message: 'boom',
      user: { id: 'someone' },
      request: {
        url: 'https://regningen.example/de/invoice',
        cookies: { session: 'secret' },
        headers: { Cookie: 'secret' },
      },
    }
    expect(beforeSend(event)).toEqual({
      message: 'boom',
      request: { url: 'https://regningen.example/de/invoice' },
    })
  })

  it('reports nothing after the tab returned to the Landing Page', () => {
    initErrorTracking(policy)
    vi.stubGlobal('window', { location: { pathname: '/en' } })
    expect(initOptions().beforeSend({ message: 'boom' })).toBeNull()
  })
})

describe('captureError', () => {
  it('delegates handled errors to the SDK', () => {
    const error = new Error('route failed')
    captureError(error)
    expect(sentry.captureException).toHaveBeenCalledWith(error)
  })
})
