import { createFileRoute, notFound } from '@tanstack/react-router'
import { NotFoundPage } from '@/components/UnavailablePage'

/** Unknown addresses count as the Application and keep its header and footer. */
export const Route = createFileRoute('/_application/$')({
  loader: () => {
    throw notFound()
  },
  notFoundComponent: NotFoundPage,
})
