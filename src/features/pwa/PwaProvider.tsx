'use client'

import * as React from 'react'
import { useSelector } from '@tanstack/react-store'
import AdaptiveDialog from '@/components/AdaptiveDialog'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/toast'
import {
  initializeInvoiceDraftPersistence,
  invoiceDraftPersistenceStore,
} from '@/features/invoicing/invoice-draft'
import { PDF_NOTIFICATION_PREFERENCE_KEY } from './notification-preference'
import {
  applyPwaUpdate,
  getPwaRegistration,
  pwaUpdatesStore,
  setPwaUpdatePromptOpen,
  startPwaUpdates,
} from './pwa-updates'
import * as m from '@/paraglide/messages'

type NotificationStatus =
  'unavailable' | 'install-required' | 'denied' | 'enabled' | 'disabled'

interface PwaContextValue {
  notificationStatus: NotificationStatus
  enableNotifications: () => Promise<void>
  disableNotifications: () => void
  reportPdfExport: (filename: string) => Promise<void>
  offlineReady: boolean
  updateAvailable: boolean
  openUpdatePrompt: () => void
  updateError: string | null
  applyUpdate: () => void
}

const PwaContext = React.createContext<PwaContextValue | null>(null)

function detectStandaloneMode() {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator &&
        (navigator as Navigator & { standalone?: boolean }).standalone === true)
    )
  } catch {
    return false
  }
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [notificationSupported, setNotificationSupported] =
    React.useState(false)
  const [notificationPermission, setNotificationPermission] = React.useState<
    NotificationPermission | 'unavailable'
  >('unavailable')
  const [notificationPreference, setNotificationPreference] =
    React.useState(false)
  const [notificationRequiresInstall, setNotificationRequiresInstall] =
    React.useState(false)
  const updates = useSelector(pwaUpdatesStore)
  const updateError = updates.error
  const updateAvailable = updates.updateAvailable || updates.reloadDeferred
  // Coming back from the Landing Page does not repeat an earlier warning.
  const lastUpdateErrorRef = React.useRef(updates.error)
  const draftPersistence = React.useSyncExternalStore(
    (onChange) => {
      const subscription = invoiceDraftPersistenceStore.subscribe(onChange)
      return () => subscription.unsubscribe()
    },
    () => invoiceDraftPersistenceStore.state,
    () => invoiceDraftPersistenceStore.state,
  )
  const hasHandledDraftError = React.useRef(false)

  React.useEffect(startPwaUpdates, [])

  React.useEffect(() => {
    if (draftPersistence.initialized) return
    void initializeInvoiceDraftPersistence()
  }, [draftPersistence.initialized])

  React.useEffect(() => {
    if (!updateError) {
      lastUpdateErrorRef.current = null
      return
    }
    if (lastUpdateErrorRef.current === updateError) return
    lastUpdateErrorRef.current = updateError
    toast.add({
      title: m.pwa_unavailable_title(),
      description: updateError,
      type: 'warning',
    })
  }, [updateError])

  React.useEffect(() => {
    if (!draftPersistence.error || hasHandledDraftError.current) return
    hasHandledDraftError.current = true
    toast.add({
      title: m.pwa_draft_storage_unavailable(),
      description: draftPersistence.error,
      type: 'warning',
    })
  }, [draftPersistence.error])

  React.useEffect(() => {
    if (!draftPersistence.error) hasHandledDraftError.current = false
  }, [draftPersistence.error])

  React.useEffect(() => {
    const syncNotificationCapabilities = () => {
      const supported =
        typeof Notification !== 'undefined' && 'serviceWorker' in navigator
      setNotificationSupported(supported)
      setNotificationPermission(
        supported ? Notification.permission : 'unavailable',
      )
      const userAgent = navigator.userAgent.toLowerCase()
      const appleMobile =
        /iphone|ipad|ipod/.test(userAgent) ||
        (navigator.platform.toLowerCase() === 'macintel' &&
          navigator.maxTouchPoints > 1)
      setNotificationRequiresInstall(appleMobile && !detectStandaloneMode())
    }

    try {
      setNotificationPreference(
        window.localStorage.getItem(PDF_NOTIFICATION_PREFERENCE_KEY) ===
          'enabled',
      )
    } catch {
      // Notification preferences are optional and never block the application.
    }
    syncNotificationCapabilities()
    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null
    window.addEventListener('focus', syncNotificationCapabilities)
    mediaQuery?.addEventListener('change', syncNotificationCapabilities)
    return () => {
      window.removeEventListener('focus', syncNotificationCapabilities)
      mediaQuery?.removeEventListener('change', syncNotificationCapabilities)
    }
  }, [])

  React.useEffect(() => {
    const checkForUpdates = () => {
      if (document.visibilityState !== 'visible') return
      void getPwaRegistration()
        ?.update()
        .catch(() => {
          // Update checks are optional and will be retried on a later focus.
        })
    }
    window.addEventListener('focus', checkForUpdates)
    document.addEventListener('visibilitychange', checkForUpdates)
    return () => {
      window.removeEventListener('focus', checkForUpdates)
      document.removeEventListener('visibilitychange', checkForUpdates)
    }
  }, [])

  const enableNotifications = React.useCallback(async () => {
    if (!notificationSupported || notificationRequiresInstall) return
    if (typeof Notification === 'undefined') return
    try {
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
      setNotificationPermission(permission)
      if (permission !== 'granted') return
      window.localStorage.setItem(PDF_NOTIFICATION_PREFERENCE_KEY, 'enabled')
      setNotificationPreference(true)
    } catch {
      setNotificationPreference(false)
    }
  }, [notificationRequiresInstall, notificationSupported])

  const disableNotifications = React.useCallback(() => {
    setNotificationPreference(false)
    try {
      window.localStorage.setItem(PDF_NOTIFICATION_PREFERENCE_KEY, 'disabled')
    } catch {
      // The in-memory opt-out still applies for this application session.
    }
  }, [])

  const reportPdfExport = React.useCallback(
    async (filename: string) => {
      if (
        !notificationSupported ||
        notificationRequiresInstall ||
        !notificationPreference ||
        notificationPermission !== 'granted' ||
        typeof Notification === 'undefined' ||
        Notification.permission !== 'granted'
      )
        return
      try {
        const registration = getPwaRegistration()
        if (!registration) return
        await registration.showNotification(m.pwa_pdf_created(), {
          body: m.pwa_pdf_downloaded({ filename }),
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        })
      } catch {
        // A local notification is optional; the successful download stays successful.
      }
    },
    [
      notificationPermission,
      notificationPreference,
      notificationRequiresInstall,
      notificationSupported,
    ],
  )

  const notificationStatus: NotificationStatus = !notificationSupported
    ? 'unavailable'
    : notificationRequiresInstall
      ? 'install-required'
      : notificationPermission === 'denied'
        ? 'denied'
        : notificationPreference && notificationPermission === 'granted'
          ? 'enabled'
          : 'disabled'

  const value = React.useMemo(
    () => ({
      notificationStatus,
      enableNotifications,
      disableNotifications,
      reportPdfExport,
      offlineReady: updates.offlineReady,
      updateAvailable,
      openUpdatePrompt: () => setPwaUpdatePromptOpen(true),
      updateError,
      applyUpdate: () => void applyPwaUpdate(),
    }),
    [
      notificationStatus,
      enableNotifications,
      disableNotifications,
      reportPdfExport,
      updates.offlineReady,
      updateAvailable,
      updateError,
    ],
  )

  return (
    <PwaContext.Provider value={value}>
      {children}
      <AdaptiveDialog
        open={updates.promptOpen}
        onOpenChange={setPwaUpdatePromptOpen}
        title={m.pwa_update_title()}
        description={m.pwa_update_description()}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setPwaUpdatePromptOpen(false)}
            >
              {m.pwa_update_later()}
            </Button>
            <Button
              onClick={() => void applyPwaUpdate()}
              disabled={updates.updateRequested}
            >
              {updates.updateRequested
                ? m.pwa_update_starting()
                : m.pwa_update_now()}
            </Button>
          </div>
        }
      >
        {updateError ? (
          <p role="alert" className="paragraph-small text-destructive">
            {updateError}
          </p>
        ) : null}
      </AdaptiveDialog>
    </PwaContext.Provider>
  )
}

export function usePwa() {
  const context = React.useContext(PwaContext)
  if (!context) throw new Error('usePwa must be used within PwaProvider.')
  return context
}

export function useOptionalPwa() {
  return React.useContext(PwaContext)
}
