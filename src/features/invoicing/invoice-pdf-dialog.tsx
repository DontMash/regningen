import { IconDownload, IconPrinter } from '@tabler/icons-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import * as m from '@/paraglide/messages'
import type { PreparedPdf, PreparedPdfDelivery } from './pdf-delivery-state'

/**
 * Offers Print and Download for a PDF that is already rendered. It stays open
 * after either action, so the business can print again or also download.
 */
export function InvoicePdfDialog({
  pdf,
  onClose,
  delivery,
}: {
  pdf: PreparedPdf | null
  onClose: () => void
  delivery: PreparedPdfDelivery
}) {
  return (
    <AlertDialog
      open={pdf !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pdf?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pdf?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.common_close()}</AlertDialogCancel>
          <Button
            type="button"
            variant="outline"
            disabled={delivery.busy}
            onClick={() => {
              if (pdf) delivery.downloadPrepared(pdf)
            }}
          >
            <IconDownload data-icon="inline-start" />
            {m.pdf_download()}
          </Button>
          <Button
            type="button"
            disabled={delivery.busy}
            onClick={() => {
              if (pdf) void delivery.printPrepared(pdf)
            }}
          >
            <IconPrinter data-icon="inline-start" />
            {m.pdf_print()}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
