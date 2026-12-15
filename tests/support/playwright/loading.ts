import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * What a page shows while its content loads: a visible skeleton hidden from
 * assistive technology inside a busy area, and the loading text in a visually
 * hidden status region next to it.
 *
 * The same placeholder serves every invoicing page, so its markup is checked
 * here once; each robot adds what the loading page must not offer yet.
 */
export async function expectAccessibleSkeletonLoading(
  page: Page,
  text: string,
) {
  const status = page.getByRole('status').filter({ hasText: text })
  await expect(status).toHaveCount(1)
  const box = await status.boundingBox()
  expect(box?.width ?? 0).toBeLessThanOrEqual(1)
  expect(box?.height ?? 0).toBeLessThanOrEqual(1)

  const busy = page.locator('[aria-busy="true"]')
  await expect(busy).toHaveCount(1)
  await expect(busy).not.toHaveAttribute('aria-hidden')
  await expect(
    busy.locator('[aria-hidden="true"] [data-slot="skeleton"]').first(),
  ).toBeVisible()
}
