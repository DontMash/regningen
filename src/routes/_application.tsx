import { createFileRoute, redirect } from '@tanstack/react-router'
import ApplicationLayout from '@/components/ApplicationLayout'
import { isLandingPage } from '@/lib/app-entry'
import {
  preloadErrorReporting,
  startErrorReporting,
} from '@/lib/error-reporting'

/**
 * The service worker always fetches the Landing Page from the network, so this
 * document may be newer than the installed version. Only the Landing Page's own
 * document counts: an Application document comes from the installed version.
 */
const isNewerVersionPossible =
  !import.meta.env.SSR &&
  isLandingPage(window.location.pathname) &&
  'serviceWorker' in navigator &&
  navigator.serviceWorker.controller !== null

/** Wraps every page of the Application; the address does not show it. */
export const Route = createFileRoute('/_application')({
  beforeLoad: async ({ cause, context, location }) => {
    if (import.meta.env.SSR) return
    // Pointing at a link loads code only. Nothing starts before the visitor
    // actually enters.
    if (cause === 'preload') {
      preloadErrorReporting(context)
      return
    }
    if (isNewerVersionPossible) {
      // Load the installed version. A newer one could change the database, and
      // the installed version could no longer open it.
      throw redirect({ href: location.publicHref, reloadDocument: true })
    }
    if (cause === 'enter') {
      // Nothing keeps loaded data current while this tab shows the Landing
      // Page: another tab may have changed or reset it in the meantime.
      context.queryClient.clear()
    }
    await startErrorReporting(context)
  },
  component: ApplicationLayout,
})
