/** Device identities as browsers report them. iPadOS Safari identifies as a Mac. */
export const userAgents = {
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  iPad: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  macintosh:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  androidPhone:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
} as const

/** What the emulated share menu does with the next share request. */
export type ShareBehavior =
  'share' | 'dismiss' | 'reject-without-tap' | { reject: unknown }

export type SharedFile = { name: string; type: string; bytes: Uint8Array }

const emulated = [
  'userAgent',
  'maxTouchPoints',
  'share',
  'canShare',
] as const satisfies ReadonlyArray<keyof Navigator>

/**
 * Emulates the browser's device identity and, unless `sharesFiles` is false, a
 * share menu that accepts PDF files. Every share request is recorded, whatever
 * the behavior, so tests can inspect what would have been printed or sent.
 */
export function emulateDevice({
  userAgent,
  maxTouchPoints = 0,
  sharesFiles = true,
}: {
  userAgent: string
  maxTouchPoints?: number
  sharesFiles?: boolean
}) {
  const requests: Array<{ keys: string[]; files: SharedFile[] }> = []
  const behaviors: ShareBehavior[] = []
  define('userAgent', userAgent)
  define('maxTouchPoints', maxTouchPoints)
  if (sharesFiles) {
    define('canShare', (data: ShareData) =>
      (data.files ?? []).every((file) => file.type === 'application/pdf'),
    )
    define('share', async (data: ShareData) => {
      const files = await Promise.all(
        (data.files ?? []).map(async (file) => ({
          name: file.name,
          type: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
        })),
      )
      requests.push({ keys: Object.keys(data), files })
      const behavior = behaviors.shift() ?? 'share'
      if (behavior === 'dismiss')
        throw new DOMException('Share canceled', 'AbortError')
      if (behavior === 'reject-without-tap')
        throw new DOMException('No recent tap', 'NotAllowedError')
      if (typeof behavior === 'object') throw behavior.reject
    })
  }
  return {
    /** Share requests in order, each with its data's keys and files. */
    requests,
    /** Queues what the share menu does next; unqueued requests are shared. */
    nextShare(behavior: ShareBehavior) {
      behaviors.push(behavior)
    },
  }
}

export const emulateMobileSharing = () =>
  emulateDevice({ userAgent: userAgents.iPhone, maxTouchPoints: 5 })

/** Restores the browser's own navigator properties. */
export function restoreDevice() {
  for (const key of emulated) Reflect.deleteProperty(navigator, key)
}

function define(key: (typeof emulated)[number], value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true })
}
