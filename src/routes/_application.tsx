import { createFileRoute } from '@tanstack/react-router'
import ApplicationLayout from '@/components/ApplicationLayout'
import {
  preloadErrorReporting,
  startErrorReporting,
} from '@/lib/error-reporting'

/** Wraps every page of the Application; the address does not show it. */
export const Route = createFileRoute('/_application')({
  beforeLoad: async ({ cause, context }) => {
    if (import.meta.env.SSR) return
    // Pointing at a link loads code only. Nothing starts before the visitor
    // actually enters.
    if (cause === 'preload') {
      preloadErrorReporting(context)
      return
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
