// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { invoicePdfPrint } from './pdf-print'
import { InvoicePdfFailure } from './generation-contract'
import {
  emulateDevice,
  emulateMobileSharing,
  restoreDevice,
  userAgents,
} from '../../../tests/support/vitest/device'

afterEach(() => restoreDevice())

describe('Print availability', () => {
  it.each([
    ['an iPhone', userAgents.iPhone, 5],
    ['an iPad identifying as an iPad', userAgents.iPad, 5],
    ['an iPad identifying as a Mac', userAgents.macintosh, 5],
    ['an Android phone', userAgents.androidPhone, 5],
    ['an Android tablet', userAgents.androidTablet, 10],
  ])(
    'offers Print on %s that can share files',
    (_device, userAgent, maxTouchPoints) => {
      emulateDevice({ userAgent, maxTouchPoints })
      expect(invoicePdfPrint.isAvailable()).toBe(true)
    },
  )

  it.each([
    ['a Mac', userAgents.macintosh, 0],
    ['a Windows touchscreen laptop', userAgents.windows, 10],
  ])(
    'keeps download-only on %s even though it can share files',
    (_device, userAgent, maxTouchPoints) => {
      emulateDevice({ userAgent, maxTouchPoints })
      expect(invoicePdfPrint.isAvailable()).toBe(false)
    },
  )

  it('keeps download-only on a mobile browser that cannot share files', () => {
    emulateDevice({
      userAgent: userAgents.iPhone,
      maxTouchPoints: 5,
      sharesFiles: false,
    })
    expect(invoicePdfPrint.isAvailable()).toBe(false)
  })

  it('keeps download-only when the browser refuses PDF files', () => {
    emulateMobileSharing()
    Object.defineProperty(navigator, 'canShare', {
      value: () => false,
      configurable: true,
    })
    expect(invoicePdfPrint.isAvailable()).toBe(false)
  })
})

describe('Print', () => {
  it('hands exactly the named PDF file, without title or text, to the share menu', async () => {
    const device = emulateMobileSharing()
    const outcome = await invoicePdfPrint.print(
      new Uint8Array([37, 80, 68, 70]),
      'Rechnung_2026-001_2026-06-15.pdf',
    )
    expect(outcome).toBe('shared')
    expect(device.requests).toEqual([
      {
        keys: ['files'],
        files: [
          {
            name: 'Rechnung_2026-001_2026-06-15.pdf',
            type: 'application/pdf',
            bytes: new Uint8Array([37, 80, 68, 70]),
          },
        ],
      },
    ])
  })

  it('reports a dismissed share menu as dismissed, not as a failure', async () => {
    emulateMobileSharing().nextShare('dismiss')
    expect(await invoicePdfPrint.print(new Uint8Array([1]), 'a.pdf')).toBe(
      'dismissed',
    )
  })

  it('asks for another tap when the browser rejects the share without a recent tap', async () => {
    emulateMobileSharing().nextShare('reject-without-tap')
    expect(await invoicePdfPrint.print(new Uint8Array([1]), 'a.pdf')).toBe(
      'needs-gesture',
    )
  })

  it('fails as a share failure, keeping the cause, for any other error', async () => {
    const cause = new DOMException('Bad data', 'DataError')
    emulateMobileSharing().nextShare({ reject: cause })
    const failure = await invoicePdfPrint
      .print(new Uint8Array([1]), 'a.pdf')
      .catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(InvoicePdfFailure)
    expect(failure).toMatchObject({ reason: 'share', cause })
  })

  it('fails as a share failure when the browser cannot share at all', async () => {
    emulateDevice({ userAgent: userAgents.iPhone, sharesFiles: false })
    await expect(
      invoicePdfPrint.print(new Uint8Array([1]), 'a.pdf'),
    ).rejects.toMatchObject({ reason: 'share' })
  })
})
