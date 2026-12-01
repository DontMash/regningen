import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import packageManifest from '../../../package.json' with { type: 'json' }
import { createReleaseCatalog } from '../../../src/lib/release-catalog'

const projectRoot = process.cwd()

export type CurrentRelease = {
  version: string
  firstHeading: string | null
}

let cached: Promise<CurrentRelease> | undefined

/**
 * The bundled release the app under test serves: the same package manifest the
 * app imports and the same catalog function it builds, so browser journeys
 * assert exactly what the app renders at any version.
 */
export function currentRelease(): Promise<CurrentRelease> {
  cached ??= readFile(join(projectRoot, 'CHANGELOG.md'), 'utf8').then(
    (changelog) => {
      const [latest] = createReleaseCatalog(changelog, packageManifest.version)
      return {
        version: packageManifest.version,
        firstHeading:
          /^###[ \t]+(.+)$/m.exec(latest.markdown)?.[1].trim() ?? null,
      }
    },
  )
  return cached
}
