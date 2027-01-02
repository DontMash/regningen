import { toast } from '@/components/ui/toast'
import * as m from '@/paraglide/messages'

/** The choice still applies to this session; only saving it failed. */
export function reportThemeSaveFailure() {
  toast.add({
    title: m.settings_theme_failed(),
    type: 'warning',
    priority: 'high',
  })
}
