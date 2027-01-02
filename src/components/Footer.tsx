import { Link } from '@tanstack/react-router'
import { cn } from 'cn'
import { buttonVariants } from '@/components/ui/button'
import { useReleaseNotes } from '@/features/release-notes/ReleaseNotesProvider'
import { useOptionalPwa } from '@/features/pwa/PwaProvider'
import * as m from '@/paraglide/messages'
import SiteFooter, { footerLinkClassName } from './SiteFooter'

export default function Footer() {
  const { applicationVersion, openReleaseNotes } = useReleaseNotes()
  const pwa = useOptionalPwa()
  return (
    <SiteFooter
      home="/invoice"
      navigation={
        <>
          <li>
            <Link to="/invoices" className={footerLinkClassName}>
              {m.shell_invoices()}
            </Link>
          </li>
          <li>
            <Link to="/invoice" className={footerLinkClassName}>
              {m.shell_invoice()}
            </Link>
          </li>
          <li>
            <Link to="/" className={footerLinkClassName}>
              {m.shell_landing_page()}
            </Link>
          </li>
        </>
      }
      status={
        <>
          {pwa?.offlineReady ? (
            <span
              className="paragraph-small text-muted-foreground"
              role="status"
            >
              {m.shell_offline_ready()}
            </span>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label={m.shell_release_notes({
                version: applicationVersion,
              })}
              onClick={openReleaseNotes}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'text-muted-foreground',
              )}
            >
              v{applicationVersion}
            </button>
            {pwa?.updateAvailable ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={pwa.openUpdatePrompt}
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'sm' }),
                  'text-primary',
                )}
              >
                {m.shell_update_available()}
              </button>
            ) : null}
          </div>
        </>
      }
    />
  )
}
