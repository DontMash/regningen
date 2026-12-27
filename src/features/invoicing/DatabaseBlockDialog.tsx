import { useSelector } from '@tanstack/react-store'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import * as m from '@/paraglide/messages'
import { databaseBlock } from './database/client'

/**
 * Blocks the page once this tab must stop using the local database: a newer
 * version changed it in another tab, or it could not be upgraded. Reloading is
 * the only way on, so the dialog cannot be dismissed.
 */
export default function DatabaseBlockDialog() {
  const reason = useSelector(databaseBlock, (state) => state.reason)
  return (
    <AlertDialog open={reason !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {reason === 'migration'
              ? m.database_failed_title()
              : m.database_outdated_title()}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {reason === 'migration'
              ? m.database_failed_description()
              : m.database_outdated_description()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => window.location.reload()}>
            {m.database_reload()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
