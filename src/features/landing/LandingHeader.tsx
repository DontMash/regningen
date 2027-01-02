import { Link } from '@tanstack/react-router'
import ThemeToggle from '@/components/ThemeToggle'
import { buttonVariants } from '@/components/ui/button'
import * as m from '@/paraglide/messages'
import { getLocale, localizeHref, setLocale } from '@/paraglide/runtime'

/** A plain link, which also remembers the choice for the next visit. */
function LanguageLink() {
  const other = getLocale() === 'de' ? 'en' : 'de'
  return (
    <a
      href={localizeHref('/', { locale: other })}
      hrefLang={other}
      lang={other}
      onClick={() => void setLocale(other, { reload: false })}
      className={buttonVariants({ variant: 'ghost' })}
    >
      {other === 'de' ? 'Deutsch' : 'English'}
    </a>
  )
}

export default function LandingHeader() {
  return (
    <header id="top" className="border-b bg-background">
      {/* Two rows on phones by a fixed width: if the text decided, the page
          would jump when the web fonts arrive. */}
      <nav
        aria-label={m.shell_main_navigation()}
        className="mx-auto flex min-h-16 max-w-7xl flex-col justify-between gap-x-4 gap-y-2 px-4 py-2 min-[28rem]:flex-row min-[28rem]:items-center"
      >
        <Link to="/" className="wordmark shrink-0 text-foreground no-underline">
          regningen
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link to="/invoice" className={buttonVariants()}>
            {m.landing_create_invoice()}
          </Link>
          <LanguageLink />
          <ThemeToggle />
        </div>
      </nav>
    </header>
  )
}
