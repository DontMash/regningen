import { useId } from 'react'
import type { ReactNode } from 'react'
import { IconDownload, IconUpload } from '@tabler/icons-react'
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
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import * as m from '@/paraglide/messages'
import type { ImportSummary, PreferenceChange } from './backup-contract'
import type { BackupImportState } from './backup-state'

export type BackupControls = {
  state: BackupImportState
  exportBackup: () => Promise<void>
  chooseFile: (file: File) => Promise<void>
  cancel: () => void
  confirm: () => Promise<void>
}

function preferenceLabel(change: PreferenceChange): string {
  switch (change) {
    case 'invoiceLanguage':
      return m.backup_changed_invoice_language()
    case 'interfaceLanguage':
      return m.backup_changed_interface_language()
    case 'theme':
      return m.backup_changed_theme()
    case 'acknowledgedReleaseNotes':
      return m.backup_changed_release_notes()
  }
}

/** One titled list of an import's consequences. */
export function SummarySection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-medium text-foreground">{title}</h3>
      <ul className="list-disc ps-5">{children}</ul>
    </section>
  )
}

/** The consequences of an import, as reviewed before anything is written. */
export function ImportSummaryDetails({ summary }: { summary: ImportSummary }) {
  const changes = [
    ...(summary.keepsLocalProfile ? [m.backup_keeps_profile()] : []),
    ...summary.changedPreferences.map(preferenceLabel),
  ]
  return (
    <div className="flex flex-col gap-3 text-sm text-muted-foreground">
      {summary.addedInvoices > 0 ||
      summary.addedProfileVersions > 0 ||
      summary.adoptsCurrentProfile ? (
        <SummarySection title={m.backup_added()}>
          {summary.addedInvoices > 0 && (
            <li>
              {m.backup_added_invoices({
                count: String(summary.addedInvoices),
                trashed: String(summary.addedTrashedInvoices),
              })}
            </li>
          )}
          {summary.addedProfileVersions > 0 && (
            <li>
              {m.backup_added_profile_versions({
                count: String(summary.addedProfileVersions),
              })}
            </li>
          )}
          {summary.adoptsCurrentProfile && <li>{m.backup_adopts_profile()}</li>}
        </SummarySection>
      ) : null}
      {summary.skippedNumbers.length > 0 && (
        <SummarySection title={m.backup_skipped()}>
          <li>
            {m.backup_skipped_numbers({
              numbers: summary.skippedNumbers.join(', '),
            })}
          </li>
        </SummarySection>
      )}
      {changes.length > 0 && (
        <SummarySection title={m.backup_changed()}>
          {changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </SummarySection>
      )}
      <SummarySection title={m.backup_risks()}>
        <li>{m.backup_risk_irreversible()}</li>
        {summary.addedInvoices > 0 && <li>{m.backup_risk_numbering()}</li>}
        <li>{m.backup_risk_external()}</li>
      </SummarySection>
    </div>
  )
}

export function BackupCard({
  controls,
  title,
  description,
  exportLabel,
  importLabel,
  exportDisabled = false,
}: {
  controls: BackupControls
  title: string
  description: string
  exportLabel: string
  importLabel: string
  exportDisabled?: boolean
}) {
  const inputId = useId()
  const { state } = controls
  const reviewed =
    state.status === 'planned' || state.status === 'applying'
      ? state.plan.summary
      : null
  const busy = state.status === 'reading' || state.status === 'applying'
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <Button
          type="button"
          variant="outline"
          disabled={exportDisabled || busy}
          onClick={() => void controls.exportBackup()}
        >
          <IconUpload data-icon="inline-start" />
          {exportLabel}
        </Button>
        <Field className="max-w-sm">
          <FieldLabel htmlFor={inputId}>
            <IconDownload className="size-4" data-icon="inline-start" />
            {importLabel}
          </FieldLabel>
          <Input
            id={inputId}
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void controls.chooseFile(file)
            }}
          />
        </Field>
      </CardContent>
      {state.status === 'reading' && (
        <p role="status" className="px-6">
          {m.backup_reading()}
        </p>
      )}
      <AlertDialog
        open={reviewed !== null}
        onOpenChange={(open) => {
          if (!open && state.status === 'planned') controls.cancel()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {reviewed?.unchanged
                ? m.backup_confirm_unchanged_title()
                : m.backup_confirm_title()}
            </AlertDialogTitle>
            <AlertDialogDescription
              render={reviewed?.unchanged ? undefined : <div />}
            >
              {reviewed?.unchanged ? (
                m.backup_confirm_unchanged()
              ) : reviewed ? (
                <ImportSummaryDetails summary={reviewed} />
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            {reviewed?.unchanged ? (
              <AlertDialogCancel>{m.backup_close()}</AlertDialogCancel>
            ) : (
              <>
                <AlertDialogCancel disabled={state.status === 'applying'}>
                  {m.backup_cancel()}
                </AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  disabled={state.status === 'applying'}
                  onClick={() => void controls.confirm()}
                >
                  <IconDownload data-icon="inline-start" />
                  {m.backup_import()}
                </AlertDialogAction>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
