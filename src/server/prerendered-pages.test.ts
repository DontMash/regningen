import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readEnvironment } from '../env.ts'
import {
  PRERENDERED_DIRECTORY,
  PRERENDERED_INDEX,
  prerenderedResponse,
  prerenderedSettings,
} from './prerendered-pages.ts'

const settings = {
  ORIGIN: 'https://regningen.example',
  ERROR_TRACKING_DSN: 'https://key@tracker.example.invalid/1',
}
let server: string

beforeAll(async () => {
  server = await mkdtemp(join(tmpdir(), 'regningen-prerendered-'))
  const directory = join(server, PRERENDERED_DIRECTORY)
  await mkdir(directory)
  await Promise.all([
    writeFile(join(directory, 'de.html'), 'page'),
    writeFile(join(directory, 'de.html.br'), 'page as br'),
    writeFile(join(directory, 'de.html.gz'), 'page as gzip'),
    writeFile(
      join(directory, PRERENDERED_INDEX),
      JSON.stringify({
        settings: prerenderedSettings(readEnvironment(settings)),
        pages: { '/de': { file: 'de.html', scriptHashes: ['hash'] } },
      }),
    ),
  ])
  vi.stubGlobal('__nitro_main__', pathToFileURL(join(server, 'index.mjs')).href)
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await rm(server, { recursive: true, force: true })
})

function respond({
  path = '/de',
  publicOrigin = settings.ORIGIN,
  method = 'GET',
  headers = {},
  environment = {},
}: {
  path?: string
  publicOrigin?: string
  method?: string
  headers?: Record<string, string>
  environment?: Record<string, string>
} = {}) {
  return prerenderedResponse(
    new Request(`http://127.0.0.1:3000${path}`, { method, headers }),
    publicOrigin + path,
    readEnvironment({ ...settings, ...environment }),
  )
}

describe('the stored page', () => {
  it('has a policy without a nonce that still allows the error tracker', () => {
    const headers = respond({ path: '/de?utm_source=test' })?.headers
    expect(headers?.get('content-type')).toBe('text/html; charset=utf-8')
    expect(headers?.get('cache-control')).toBe('private, no-cache')
    const policy = headers?.get('content-security-policy')
    expect(policy).toContain("script-src 'self' 'sha256-hash';")
    expect(policy).toContain("connect-src 'self' https://tracker.example")
    expect(policy).not.toContain('nonce')
  })

  it.each([
    ['gzip, deflate, br, zstd', 'br', 'page as br'],
    ['gzip, br;q=0', 'gzip', 'page as gzip'],
    ['identity', null, 'page'],
  ])('answers Accept-Encoding "%s"', async (accepted, encoding, body) => {
    const response = respond({ headers: { 'Accept-Encoding': accepted } })
    expect(response?.headers.get('content-encoding')).toBe(encoding)
    expect(response?.headers.get('content-length')).toBe(String(body.length))
    expect(await response?.text()).toBe(body)
  })

  it('is not sent again while it is current', async () => {
    const etag = respond()?.headers.get('etag')
    const unchanged = respond({
      headers: { 'If-None-Match': `"other", W/${etag}` },
    })
    expect(unchanged?.status).toBe(304)
    expect(await unchanged?.text()).toBe('')
    expect(respond({ headers: { 'If-None-Match': '"other"' } })?.status).toBe(
      200,
    )
  })

  it('has no body in the answer to HEAD', async () => {
    const response = respond({ method: 'HEAD' })
    expect(response?.headers.get('content-length')).toBe('4')
    expect(await response?.text()).toBe('')
  })

  it.each([
    ['another public address', { publicOrigin: 'https://preview.example' }],
    ['another page', { path: '/de/rechnung' }],
    ['another method', { method: 'POST' }],
    ['a client that wants no HTML', { headers: { Accept: 'image/png' } }],
    [
      'a server with other settings than the build',
      {
        environment: {
          ERROR_TRACKING_DSN: 'https://key@other.example.invalid/1',
        },
      },
    ],
  ])('is not used for %s', (_case, request) => {
    expect(respond(request)).toBeNull()
  })
})
