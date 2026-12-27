import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'
import { getLocale } from '@/paraglide/runtime'
import type { InvoiceVersion } from './invoice-archive-contract'
import type { createInvoiceEditorState } from './invoice-editor-state'

export type ArchivedDraftLoading = Pick<
  ReturnType<typeof createInvoiceEditorState>,
  'requiresLoadConfirmation' | 'loadArchivedInvoice'
>

/** Loads an archived version into the editor, asking first when that would replace working data. */
export function useLoadIntoEditor(editor: ArchivedDraftLoading) {
  const navigate = useNavigate()
  const [pending, setPending] = useState<InvoiceVersion | null>(null)

  function apply(version: InvoiceVersion) {
    setPending(null)
    editor.loadArchivedInvoice(version.invoice, getLocale())
    toast.add({ title: m.archive_loaded(), type: 'success' })
    void navigate({ to: '/invoice' })
  }

  return {
    pending,
    request(version: InvoiceVersion) {
      if (editor.requiresLoadConfirmation()) setPending(version)
      else apply(version)
    },
    confirm() {
      if (pending) apply(pending)
    },
    cancel() {
      setPending(null)
    },
  }
}

export function LoadIntoEditorDialog({
  load,
}: {
  load: ReturnType<typeof useLoadIntoEditor>
}) {
  return (
    <AlertDialog
      open={load.pending !== null}
      onOpenChange={(open) => {
        if (!open) load.cancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {m.archive_load_confirm_title({
              number: load.pending?.invoice.number ?? '',
            })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {m.archive_load_confirm_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.invoice_cancel()}</AlertDialogCancel>
          <AlertDialogAction onClick={load.confirm}>
            {m.archive_load()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
