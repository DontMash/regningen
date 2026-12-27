import { describe, expect, it } from 'vitest'
import {
  archivedPdfFilename,
  computeNextNumber,
} from './invoice-archive-domain'
import { canonicalJson, sha256ContentHash } from './invoice-archive-hash'
import type { InvoiceVersion } from './invoice-archive-contract'

describe('next invoice number', () => {
  it('returns null when no numeric number exists', () => {
    expect(computeNextNumber(['RE-abc', 'Rechnung'], 40)).toBeNull()
    expect(computeNextNumber([], 40)).toBeNull()
  })

  it('increments the highest trailing digit run preserving prefix and padding', () => {
    expect(computeNextNumber(['2025-007', '2025-003'], 40)).toBe('2025-008')
  })

  it('grows the suffix width when the increment overflows the padding', () => {
    expect(computeNextNumber(['2025-099'], 40)).toBe('2025-100')
    expect(computeNextNumber(['007'], 40)).toBe('008')
  })

  it('breaks numeric ties by the full string', () => {
    expect(computeNextNumber(['B-10', 'A-10'], 40)).toBe('B-11')
  })

  it('ignores non-numeric numbers', () => {
    expect(computeNextNumber(['free-form', '2026-040'], 40)).toBe('2026-041')
  })

  it('returns null when the next number would exceed the field limit', () => {
    const number = 'x'.repeat(36) + '-9999'
    expect(computeNextNumber([number], 40)).toBeNull()
    expect(computeNextNumber([number], 42)).toBe('x'.repeat(36) + '-10000')
  })
})

describe('content hash', () => {
  it('hashes canonical JSON so key order does not change the content hash', async () => {
    const a = await sha256ContentHash({ x: 1, y: { b: 2, a: 1 } })
    const b = await sha256ContentHash({ y: { a: 1, b: 2 }, x: 1 })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(canonicalJson({ b: [1, { d: 2, c: 3 }] })).toBe(
      '{"b":[1,{"c":3,"d":2}]}',
    )
  })
})

describe('archived PDF filename', () => {
  const name = ({ number, date }: { number: string; date: string }) =>
    `Rechnung_${number}_${date}.pdf`
  const version = (number: string, versionNumber: number): InvoiceVersion => ({
    version: versionNumber,
    createdAt: '2026-06-15T10:00:00.000Z',
    contentHash: 'hash',
    profileVersionId: 'profile',
    invoice: {
      number,
      date: '2026-06-15',
      subject: '',
      company: '',
      name: 'Max Mustermann',
      street: 'Musterstraße 1',
      postalCode: '20095',
      town: 'Hamburg',
      rate: 19,
      positions: [{ description: 'Catering', grossAmount: 11900 }],
    },
    totals: { gross: 11900, net: 10000, tax: 1900 },
  })

  it('makes the number filename-safe and names the first version plainly', () => {
    expect(archivedPdfFilename(version('RE/2026 001', 1), name)).toBe(
      'Rechnung_RE_2026_001_2026-06-15.pdf',
    )
  })

  it('suffixes later versions with their version number', () => {
    expect(archivedPdfFilename(version('2026-001', 2), name)).toBe(
      'Rechnung_2026-001_2026-06-15-v2.pdf',
    )
  })
})
