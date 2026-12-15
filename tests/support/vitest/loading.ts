import { screen } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * What assistive technology gets while content loads: the loading text in a
 * visually hidden status region next to the busy area, whose skeleton stays
 * hidden. Sighted users see only the skeleton.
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
  expect(busy).toHaveAttribute('aria-hidden', 'true')
  expect(busy?.querySelector('[data-slot="skeleton"]')).not.toBeNull()
}
