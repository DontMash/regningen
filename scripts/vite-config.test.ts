import { expect, test } from 'vitest'
import config from '../vite.config.ts'

// `sentry-cli sourcemaps inject` only processes bundles that carry a
// sourceMappingURL comment, so production builds must emit visible sourcemaps
// (not `hidden`) for the release pipeline to upload them.
test('production build emits sourcemaps so release CI can upload them', async () => {
  const resolved =
    typeof config === 'function'
      ? await config({ command: 'build', mode: 'production' })
      : config
  expect(resolved.build?.sourcemap).toBe(true)
})
