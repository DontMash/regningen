import { spawnSync } from 'node:child_process'
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadEnv } from 'vite'
import { prerenderLandingPage } from './prerender-landing-page.ts'

const vite = fileURLToPath(
  new URL('./bin/vite.js', import.meta.resolve('vite/package.json')),
)
const result = spawnSync(
  process.execPath,
  [vite, 'build', ...process.argv.slice(2)],
  { stdio: 'inherit' },
)

if (result.error) throw result.error
if (result.status !== 0) {
  process.exitCode = result.status ?? 1
} else {
  copyFileSync('LICENSE', '.output/LICENSE')
  // Vite accepts more options than the one that matters here.
  const { values } = parseArgs({
    options: { mode: { type: 'string', short: 'm', default: 'production' } },
    strict: false,
  })
  await prerenderLandingPage(loadEnv(String(values.mode), process.cwd(), ''))
}
