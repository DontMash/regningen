import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { readEnvironment } from '../src/env.ts'
import { landingPaths } from '../src/lib/app-entry.ts'
import {
  PRERENDERED_DIRECTORY,
  PRERENDERED_INDEX,
  prerenderedSettings,
} from '../src/server/prerendered-pages.ts'
import type { PrerenderedPages } from '../src/server/prerendered-pages.ts'
import { compressFiles } from './compress-files.ts'

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  probe.close()
  await once(probe, 'close')
  if (!address || typeof address === 'string')
    throw new Error('No port is available for prerendering.')
  return address.port
}

/**
 * Load the page's scripts only once its content is visible. The text and links
 * work without them, and on a slow connection they would delay both. All are
 * then requested at once, as the preloads in the original document would.
 */
function startAfterFirstPaint(path: string, html: string) {
  const preloads: string[] = []
  let entry: string | undefined
  const document = html
    .replace(/<link rel="modulepreload" href="([^"]*)"\/>/g, (_, href) => {
      preloads.push(href)
      return ''
    })
    .replace(
      /<script type="module" async="" src="([^"]*)"><\/script>/,
      (_, src) => {
        entry = src
        // The timer covers a browser that never reports a paint. The script
        // removes itself, because React does not expect it during hydration.
        return `<script>(function(){var started=false;function start(){if(started)return;started=true;${JSON.stringify(preloads)}.forEach(function(href){var link=document.createElement('link');link.rel='modulepreload';link.href=href;document.head.append(link)});var script=document.createElement('script');script.type='module';script.async=true;script.src=${JSON.stringify(src)};document.head.append(script)}setTimeout(start,3000);new PerformanceObserver(function(list){if(list.getEntriesByName('first-contentful-paint').length)start()}).observe({type:'paint',buffered:true})})();document.currentScript.remove()</script>`
      },
    )
  if (
    !entry ||
    preloads.length === 0 ||
    document.includes('<link rel="modulepreload"')
  )
    throw new Error(`The scripts of ${path} were not found.`)
  return document
}

/**
 * Turn a response into a document that can be stored: a nonce must be new for
 * every response, so the hashes of the inline scripts replace it.
 */
function storable(path: string, html: string, policy: string) {
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1]
  if (!nonce) throw new Error(`${path} was rendered without a nonce.`)
  const document = startAfterFirstPaint(
    path,
    html
      .replace(`<meta property="csp-nonce" content="${nonce}"/>`, '')
      .replaceAll(` nonce="${nonce}"`, ''),
  )
  if (document.includes(nonce))
    throw new Error(`${path} still contains its nonce.`)
  const scriptHashes = Array.from(
    document.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g),
  )
    .filter(
      ([, attributes]) =>
        !/\ssrc=/.test(attributes) &&
        // Data, which no policy applies to.
        !attributes.includes('application/ld+json'),
    )
    .map(([, , script]) => createHash('sha256').update(script).digest('base64'))
  return { document, scriptHashes: [...new Set(scriptHashes)] }
}

/**
 * Store the Landing Page as the finished server renders it for the configured
 * public address. Without one, the page is not indexable and nothing is stored.
 */
export async function prerenderLandingPage(
  values: Record<string, string | undefined>,
) {
  const environment = readEnvironment(values)
  const directory = resolve('.output/server', PRERENDERED_DIRECTORY)
  await rm(directory, { recursive: true, force: true })
  if (environment.ORIGIN === undefined) return
  const { host, protocol } = new URL(environment.ORIGIN)

  const port = await freePort()
  const server = spawn(
    process.execPath,
    [resolve('.output/server/index.mjs')],
    {
      env: {
        ...values,
        // Lets the requests below arrive under the public address.
        TRUST_PROXY: 'true',
        NITRO_HOST: '127.0.0.1',
        NITRO_PORT: String(port),
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  )
  const exited = once(server, 'exit')
  try {
    const deadline = Date.now() + 30_000
    while (
      !(await fetch(`http://127.0.0.1:${port}/healthz`).then(
        (response) => response.ok,
        () => false,
      ))
    ) {
      if (server.exitCode !== null || Date.now() > deadline)
        throw new Error('The built server did not start for prerendering.')
      await delay(100)
    }

    const pages: PrerenderedPages['pages'] = {}
    await mkdir(directory)
    for (const [locale, path] of Object.entries(landingPaths)) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers: {
          Accept: 'text/html',
          'X-Forwarded-Host': host,
          'X-Forwarded-Proto': protocol.slice(0, -1),
        },
        redirect: 'error',
      })
      const html = await response.text()
      // A page that failed to render, or for another address, is `noindex`.
      if (
        !response.ok ||
        response.headers.has('X-Robots-Tag') ||
        !html.includes('<meta name="robots" content="index, follow"') ||
        !html.includes('<h1')
      )
        throw new Error(`${path} could not be prerendered.`)
      const { document, scriptHashes } = storable(
        path,
        html,
        response.headers.get('Content-Security-Policy') ?? '',
      )
      const file = `${locale}.html`
      await writeFile(join(directory, file), document)
      pages[path] = { file, scriptHashes }
    }
    await compressFiles(directory)
    await writeFile(
      join(directory, PRERENDERED_INDEX),
      JSON.stringify({
        settings: prerenderedSettings(environment),
        pages,
      } satisfies PrerenderedPages),
    )
  } finally {
    server.kill()
    await exited
  }
}
