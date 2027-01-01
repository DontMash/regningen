import { readFile, readdir, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants, gzip } from 'node:zlib'

/** Images and fonts are compressed already; source maps never ship. */
const compressibleExtensions = new Set([
  '.css',
  '.html',
  '.js',
  '.json',
  '.mjs',
  '.svg',
  '.txt',
  '.wasm',
  '.webmanifest',
])
/** Below this, headers and the extra file outweigh the saving. */
const minimumBytes = 1024

const compressors = {
  '.br': (content: Buffer) =>
    promisify(brotliCompress)(content, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: content.length,
      },
    }),
  '.gz': (content: Buffer) =>
    promisify(gzip)(content, { level: constants.Z_BEST_COMPRESSION }),
}

/**
 * Store a Brotli and a gzip version beside every compressible file. Nitro
 * serves the one the browser accepts. It reads the directory while it builds
 * the server, so the files must be complete before that.
 */
export async function compressPublicFiles(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  })
  await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isFile() && compressibleExtensions.has(extname(entry.name)),
      )
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name)
        const content = await readFile(path)
        if (content.length < minimumBytes) return
        await Promise.all(
          Object.entries(compressors).map(async ([extension, compress]) =>
            writeFile(path + extension, await compress(content)),
          ),
        )
      }),
  )
}
