import { screen } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * What assistive technology gets while content loads: the loading text in a
 * visually hidden status region next to a busy area, whose skeleton stays
 * hidden. Sighted users see only the skeleton.
 *
 * The same placeholder serves every invoicing page, so its markup is checked
 * here once; each robot adds what the loading page must not offer yet.
 */
export function expectAccessibleSkeletonLoading(text: string) {
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent(text)
  expect(status).toHaveClass('sr-only')
  expect(status.closest('[aria-busy="true"]')).toBeNull()
  const busy = status.parentElement?.querySelector(
    ':scope > [aria-busy="true"]',
  )
  expect(busy).toBeInstanceOf(HTMLElement)
  expect(busy).not.toHaveAttribute('aria-hidden')
  const skeleton = busy?.querySelector('[data-slot="skeleton"]')
  expect(skeleton).toBeInstanceOf(HTMLElement)
  expect(skeleton?.closest('[aria-hidden="true"]')).not.toBeNull()
}
