// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from '@/components/ui/toast'
import { setLocale } from '@/paraglide/runtime'
import type { ImportOutcome } from '@/features/invoicing/backup-contract'
import type { createBackupHooks } from '@/features/invoicing/backup-state'
import { createFullBackupHook } from './full-backup'

const imported: ImportOutcome = {
  status: 'imported',
  addedInvoices: 2,
  addedProfileVersions: 1,
  skippedNumbers: ['2026-001'],
  interfaceLanguage: 'en',
}

/** Mounts the hook and returns how it finishes a confirmed import. */
function mountFullBackup(switchInterfaceLanguage: () => Promise<boolean>) {
  let finish: ((outcome: ImportOutcome) => void | Promise<void>) | undefined
  const hooks = {
    useBackup: (_kind, options) => {
      finish = options?.onImported
      // These tests use only the finished-import callback, never the controls.
      return {} as ReturnType<ReturnType<typeof createBackupHooks>['useBackup']>
    },
  } satisfies ReturnType<typeof createBackupHooks>
  const useFullBackup = createFullBackupHook({
    hooks,
    switchInterfaceLanguage,
    session: () => window.sessionStorage,
  })
  const view = renderHook(() => useFullBackup())
  return {
    finish: (outcome: ImportOutcome) => {
      if (!finish) throw new Error('The Full Backup import was not wired.')
      return finish(outcome)
    },
    unmount: view.unmount,
  }
}

beforeEach(() => {
  setLocale('de', { reload: false })
  window.sessionStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

describe('Full Backup import report', () => {
  it('reports right away when switching to the imported interface language is declined', async () => {
    const reported = vi.spyOn(toast, 'add')
    const { finish, unmount } = mountFullBackup(async () => false)
    await finish(imported)
    expect(reported).toHaveBeenCalledTimes(1)
    expect(reported.mock.calls[0][0]).toMatchObject({
      title: 'Sicherung importiert',
    })
    unmount()

    mountFullBackup(async () => false)
    expect(reported).toHaveBeenCalledTimes(1)
  })

  it('reports after the reload into the imported interface language', async () => {
    const reported = vi.spyOn(toast, 'add')
    const { finish, unmount } = mountFullBackup(async () => true)
    await finish(imported)
    expect(reported).not.toHaveBeenCalled()
    unmount()

    mountFullBackup(async () => true)
    expect(reported).toHaveBeenCalledTimes(1)
    expect(reported.mock.calls[0][0]).toMatchObject({
      description:
        'Rechnungen hinzugefügt: 2. Übersprungen: 1. Versionen des Unternehmensprofils hinzugefügt: 1.',
    })
  })
})
