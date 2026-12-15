import type { ReactNode } from 'react'

/**
 * Stands in for content that has not loaded yet. Sighted users see the
 * skeleton; assistive technology gets the loading text instead. The status
 * sits outside the busy area so screen readers do not hold its announcement
 * back until loading ends.
 */
export function LoadingPlaceholder({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  /** The skeleton, hidden from assistive technology. */
  children: ReactNode
}) {
  return (
    <div className={className}>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-busy="true" aria-hidden="true">
        {children}
      </div>
    </div>
  )
}
