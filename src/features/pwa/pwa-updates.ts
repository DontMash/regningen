import { Store } from '@tanstack/react-store'
import { registerSW } from 'virtual:pwa-register'
import { waitForInvoiceDraftPersistence } from '@/features/invoicing/invoice-draft'
import { confirmDiscardProfileChanges } from '@/features/invoicing/profile-editing'
import { getCompletedApplicationResetGeneration } from '@/lib/application-reset-generation'
import * as m from '@/paraglide/messages'
import { waitForPwaCriticalOperations } from './pwa-critical-operations'

interface PwaUpdates {
  offlineReady: boolean
  updateAvailable: boolean
  /** The new worker already took over, but this tab kept its unsaved changes. */
  reloadDeferred: boolean
  updateRequested: boolean
  promptOpen: boolean
  error: string | null
}

const initialState: PwaUpdates = {
  offlineReady: false,
  updateAvailable: false,
  reloadDeferred: false,
  updateRequested: false,
  promptOpen: false,
  error: null,
}

/**
 * The service worker belongs to the page load, not to the Application's layout:
 * leaving for the Landing Page and coming back must neither register it twice
 * nor lose an update that is waiting.
 */
export const pwaUpdatesStore = new Store(initialState)

let updateServiceWorker: ReturnType<typeof registerSW> | undefined
let registration: ServiceWorkerRegistration | undefined
let reloadStarted = false

function update(changes: Partial<PwaUpdates>) {
  pwaUpdatesStore.setState((current) => ({ ...current, ...changes }))
}

async function reloadWhenSafe() {
  if (reloadStarted) return
  reloadStarted = true
  const resetGeneration = getCompletedApplicationResetGeneration()
  await waitForPwaCriticalOperations()
  await waitForInvoiceDraftPersistence()
  if (!(await confirmDiscardProfileChanges())) {
    reloadStarted = false
    update({ reloadDeferred: true, updateRequested: false, promptOpen: false })
    return
  }
  await waitForPwaCriticalOperations()
  if (resetGeneration !== getCompletedApplicationResetGeneration()) {
    // Successful reset already navigates to fresh Profil setup.
    reloadStarted = false
    return
  }
  update({ reloadDeferred: false })
  window.location.reload()
}

/** Registers the service worker once per page load. */
export function startPwaUpdates() {
  if (updateServiceWorker) return
  updateServiceWorker = registerSW({
    immediate: true,
    onNeedRefresh: () =>
      pwaUpdatesStore.setState((current) => ({
        ...current,
        updateAvailable: true,
        // Prompt once; afterwards the footer keeps offering the update.
        promptOpen: current.promptOpen || !current.updateAvailable,
      })),
    onOfflineReady: () => update({ offlineReady: true }),
    onNeedReload: () => void reloadWhenSafe(),
    onRegisteredSW: (_scriptUrl, registered) => {
      registration = registered
    },
    onRegisterError: (error: unknown) =>
      update({
        error:
          error instanceof Error
            ? m.pwa_registration_error_detail({ detail: error.message })
            : m.pwa_registration_error(),
      }),
  })
}

export function getPwaRegistration() {
  return registration
}

export function setPwaUpdatePromptOpen(open: boolean) {
  const { updateAvailable, reloadDeferred } = pwaUpdatesStore.state
  if (open && !updateAvailable && !reloadDeferred) return
  update({ promptOpen: open })
}

export async function applyPwaUpdate() {
  const { updateRequested, reloadDeferred, updateAvailable } =
    pwaUpdatesStore.state
  if (updateRequested || (!reloadDeferred && !updateAvailable)) return
  update({ updateRequested: true, error: null })
  if (!(await confirmDiscardProfileChanges())) {
    update({ updateRequested: false })
    return
  }
  if (reloadDeferred) {
    await reloadWhenSafe()
    return
  }
  try {
    await updateServiceWorker?.()
  } catch (error) {
    update({
      updateRequested: false,
      error:
        error instanceof Error
          ? m.pwa_update_error_detail({ detail: error.message })
          : m.pwa_update_error(),
    })
  }
}

/** Tests share one page load; each of them starts with a fresh one. */
export function disposePwaUpdates() {
  updateServiceWorker = undefined
  registration = undefined
  reloadStarted = false
  pwaUpdatesStore.setState(() => initialState)
}
