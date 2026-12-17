import { InvoicePdfFailure } from './generation-contract'
import type { InvoicePdfPrint } from './generation-contract'

/*
 * Print hands the PDF to the native share menu, whose Print entry reaches the
 * printer on mobile devices. Printing from the page itself (a PDF in an iframe
 * or object) is not an option: the security policy forbids frames and objects,
 * and iPad Safari does not print embedded PDFs reliably.
 */

const PDF_TYPE = 'application/pdf'

/** iOS, iPadOS and Android; iPadOS Safari identifies as a Mac with touch points. */
function isMobileDevice(): boolean {
  const { userAgent, maxTouchPoints } = navigator
  return (
    /Android|iPhone|iPad|iPod/.test(userAgent) ||
    (userAgent.includes('Macintosh') && maxTouchPoints > 1)
  )
}

function pdfFile(bytes: Uint8Array, filename: string): File {
  // Copy into an ArrayBuffer-backed view; a SharedArrayBuffer is not a BlobPart.
  return new File([Uint8Array.from(bytes).buffer], filename, { type: PDF_TYPE })
}

function canSharePdf(): boolean {
  if (
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  )
    return false
  try {
    return navigator.canShare({
      files: [pdfFile(new Uint8Array(), 'invoice.pdf')],
    })
  } catch {
    return false
  }
}

export const invoicePdfPrint: InvoicePdfPrint = {
  isAvailable: () =>
    typeof navigator !== 'undefined' && isMobileDevice() && canSharePdf(),

  async print(bytes, filename) {
    if (typeof navigator.share !== 'function')
      throw new InvoicePdfFailure('share')
    try {
      // Only the file: added text becomes a separate item that may be printed or sent too.
      await navigator.share({ files: [pdfFile(bytes, filename)] })
      return 'shared'
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError')
        return 'dismissed'
      if (cause instanceof DOMException && cause.name === 'NotAllowedError')
        return 'needs-gesture'
      throw new InvoicePdfFailure('share', { cause })
    }
  },
}
