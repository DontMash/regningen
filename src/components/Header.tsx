import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { Link } from '@tanstack/react-router'
import {
  IconFile,
  IconFiles,
  IconMenu2,
  IconSettings,
  IconUser,
  IconX,
} from '@tabler/icons-react'
import {
  useBusinessProfile,
  useProfileStorageSync,
} from '@/features/invoicing/business-profile-query'
import ThemeToggle from './ThemeToggle'
import { reportThemeSaveFailure } from '@/features/settings/theme-save-failure'
import { LanguageSelect } from '@/components/LanguageSelect'
import * as m from '@/paraglide/messages'
import { buttonVariants } from './ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from './ui/drawer'

function InvoiceLink({ onClick }: { onClick?: () => void }) {
  return (
    <Link to="/invoice" onClick={onClick} className={buttonVariants()}>
      <IconFile data-icon="inline-start" />
      {m.shell_invoice()}
    </Link>
  )
}

function DrawerLink({
  to,
  icon,
  label,
  onClick,
  variant = 'outline',
}: {
  to: '/invoice' | '/invoices' | '/settings' | '/settings/profile'
  icon: React.ReactNode
  label: string
  onClick?: () => void
  variant?: 'default' | 'outline'
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(buttonVariants({ variant }), 'w-full justify-start')}
    >
      {icon}
      {label}
    </Link>
  )
}

function SettingsShortcut({ onClick }: { onClick?: () => void }) {
  return (
    <Link
      to="/settings"
      onClick={onClick}
      aria-label={m.shell_settings()}
      title={m.shell_settings()}
      className={buttonVariants({ variant: 'outline', size: 'icon' })}
    >
      <IconSettings aria-hidden="true" />
    </Link>
  )
}

export default function Header() {
  const { data: currentProfile } = useBusinessProfile()
  useProfileStorageSync()
  const businessName = currentProfile?.profile.businessName.trim()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeFocus = useRef<'trigger' | 'content' | 'none'>('trigger')
  const drawerContent = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = () => {
      if (desktop.matches) {
        closeFocus.current = 'none'
        setMenuOpen(false)
      }
    }
    closeOnDesktop()
    desktop.addEventListener('change', closeOnDesktop)
    return () => desktop.removeEventListener('change', closeOnDesktop)
  }, [])

  function closeForNavigation() {
    closeFocus.current = 'content'
    setMenuOpen(false)
  }

  return (
    <header id="top" className="border-b bg-background">
      <nav
        aria-label={m.shell_main_navigation()}
        className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to="/invoice"
            className="wordmark shrink-0 text-foreground no-underline"
          >
            regningen
          </Link>
          {businessName && (
            <span
              className="paragraph-small hidden max-w-40 truncate text-muted-foreground sm:max-w-64 lg:inline"
              title={businessName}
            >
              {businessName}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-3 lg:flex">
            <Link
              to="/invoices"
              className={buttonVariants({ variant: 'outline' })}
            >
              <IconFiles data-icon="inline-start" />
              {m.shell_invoices()}
            </Link>
            <InvoiceLink />
            <SettingsShortcut />
            <ThemeToggle onSaveFailed={reportThemeSaveFailure} />
          </div>
          <LanguageSelect compact />
          <Drawer
            open={menuOpen}
            onOpenChange={(open) => {
              if (open) closeFocus.current = 'trigger'
              setMenuOpen(open)
            }}
            swipeDirection="right"
            onOpenChangeComplete={(open) => {
              if (
                !open &&
                closeFocus.current === 'content' &&
                !document.querySelector('[role="alertdialog"]') &&
                (document.activeElement === document.body ||
                  drawerContent.current?.contains(document.activeElement))
              ) {
                // Navigation may already have allowed editing before the closing
                // animation ends. Never steal focus back from that newer interaction.
                // Otherwise focus the stable main region, not a replaced route child.
                document
                  .getElementById('hauptinhalt')
                  ?.focus({ preventScroll: true })
              }
            }}
          >
            <DrawerTrigger
              aria-label={m.shell_open_menu()}
              className={cn(
                buttonVariants({ variant: 'outline', size: 'icon' }),
                'lg:hidden',
              )}
            >
              <IconMenu2 aria-hidden="true" />
            </DrawerTrigger>
            <DrawerContent
              ref={drawerContent}
              finalFocus={() => closeFocus.current === 'trigger'}
              className="h-dvh data-[swipe-axis=x]:[--drawer-content-width:100%] data-[swipe-axis=x]:sm:[--drawer-content-width:24rem] max-sm:data-[swipe-direction=right]:rounded-none"
            >
              <div className="flex shrink-0 items-center justify-end p-4">
                <DrawerTitle className="sr-only">
                  {m.shell_navigation()}
                </DrawerTitle>
                <DrawerClose
                  aria-label={m.shell_close_menu()}
                  className={buttonVariants({ variant: 'ghost', size: 'icon' })}
                >
                  <IconX aria-hidden="true" />
                </DrawerClose>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-4">
                {businessName && (
                  <p className="paragraph-small wrap-anywhere text-muted-foreground">
                    {businessName}
                  </p>
                )}
                <nav aria-label={m.shell_menu_navigation()}>
                  <ul className="flex flex-col gap-3">
                    <li>
                      <DrawerLink
                        to="/invoice"
                        variant="default"
                        icon={<IconFile data-icon="inline-start" />}
                        label={m.shell_invoice()}
                        onClick={closeForNavigation}
                      />
                    </li>
                    <li>
                      <DrawerLink
                        to="/invoices"
                        icon={<IconFiles data-icon="inline-start" />}
                        label={m.shell_invoices()}
                        onClick={closeForNavigation}
                      />
                    </li>
                    <li>
                      <DrawerLink
                        to="/settings/profile"
                        icon={<IconUser data-icon="inline-start" />}
                        label={m.settings_profile()}
                        onClick={closeForNavigation}
                      />
                    </li>
                    <li>
                      <DrawerLink
                        to="/settings"
                        icon={<IconSettings data-icon="inline-start" />}
                        label={m.shell_settings()}
                        onClick={closeForNavigation}
                      />
                    </li>
                  </ul>
                </nav>
              </div>
              <div className="flex shrink-0 items-center justify-end gap-3 p-4">
                <ThemeToggle onSaveFailed={reportThemeSaveFailure} />
              </div>
            </DrawerContent>
          </Drawer>
        </div>
      </nav>
    </header>
  )
}
