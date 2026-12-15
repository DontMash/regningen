import type { ReactNode } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Stands in for content that has not loaded yet. Sighted users see the
 * skeleton; assistive technology gets the loading text instead. The status
 * sits outside the busy area so screen readers do not hold its announcement
 * back until loading ends. The busy area stays in the accessibility tree;
 * only the skeleton inside it is hidden.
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
      <div aria-busy="true">
        <div aria-hidden="true">{children}</div>
      </div>
    </div>
  )
}

/** A form card: title, description and labelled fields in two columns. */
export function FormCardSkeleton({ fields }: { fields: number }) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-2">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-4 w-full max-w-sm" />
      </CardHeader>
      <CardContent className="grid gap-5 md:grid-cols-2">
        {Array.from({ length: fields }, (_, index) => (
          <div key={index} className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
