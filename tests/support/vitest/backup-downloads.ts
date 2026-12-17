import { vi } from 'vitest'

/**
 * Initiated Backup downloads with the Blob handed to the browser. jsdom proves
 * initiation and the handed contents, not the file the browser saves.
 */
export function interceptBackupDownloads() {
  const files: { name: string; blob: Blob }[] = []
  let handed: Blob | undefined
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        handed = blob
        return 'blob:backup'
      }),
      revokeObjectURL: vi.fn(),
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (handed) files.push({ name: this.download, blob: handed })
  })
  return {
    names: () => files.map((file) => file.name),
    /** The handed download as a file a user could choose for import. */
    async asFile(index = 0) {
      const file = files.at(index)
      if (!file) throw new Error(`No Backup download #${index} was initiated.`)
      return new File([await file.blob.text()], file.name)
    },
  }
}
