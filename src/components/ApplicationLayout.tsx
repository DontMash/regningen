import { useEffect } from 'react'
import { Outlet, useRouter } from '@tanstack/react-router'
import { CSPProvider } from '@base-ui/react/csp-provider'
import Footer from './Footer'
import Header from './Header'
import { Toaster } from '@/components/ui/toast'
import DatabaseBlockDialog from '@/features/invoicing/DatabaseBlockDialog'
import { PwaProvider } from '@/features/pwa/PwaProvider'
import { ReleaseNotesComposition as ReleaseNotesProvider } from '@/features/release-notes/ReleaseNotesComposition'
import ApplicationResetListener from '@/features/settings/ApplicationResetListener'
import SettingsGuards from '@/features/settings/SettingsGuards'
import { initializeInvoiceLanguagePreference } from '@/lib/invoice-language'

/**
 * Everything the Application's pages share. It unmounts while this tab shows
 * the Landing Page, so state that must survive a visit there lives outside it.
 */
export default function ApplicationLayout() {
  const nonce = useRouter().options.ssr?.nonce
  useEffect(initializeInvoiceLanguagePreference, [])
  return (
    // A visitor who enters from the prerendered Landing Page keeps its policy,
    // which has no nonce. Base UI's style elements would be blocked there, so
    // styles.css contains their rules instead.
    <CSPProvider nonce={nonce} disableStyleElements>
      <PwaProvider>
        <ReleaseNotesProvider>
          {/* Before the pages, which may notify as soon as they mount. */}
          <Toaster />
          <ApplicationResetListener />
          <SettingsGuards />
          <DatabaseBlockDialog />
          <Header />
          <main id="hauptinhalt" tabIndex={-1} className="min-h-screen">
            <Outlet />
          </main>
          <Footer />
        </ReleaseNotesProvider>
      </PwaProvider>
    </CSPProvider>
  )
}
