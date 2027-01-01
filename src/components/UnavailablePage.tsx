import { useEffect } from 'react'
import { Link } from '@tanstack/react-router'
import { reportError } from '@/lib/error-reporting'
import * as m from '@/paraglide/messages'

function UnavailablePage({ title }: { title: string }) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-12">
      <h1 className="heading-1">{title}</h1>
      <Link
        to="/"
        className="paragraph text-primary underline underline-offset-4"
      >
        {m.common_home()}
      </Link>
    </div>
  )
}

export function NotFoundPage() {
  return <UnavailablePage title={m.common_not_found()} />
}

// Route render and loader errors are caught by the router's boundary, so the
// error tracker's global handlers never see them: report them here, once per
// error. Effects never run during SSR.
export function ErrorPage({ error }: { error: unknown }) {
  useEffect(() => reportError(error), [error])
  return <UnavailablePage title={m.common_unavailable()} />
}
