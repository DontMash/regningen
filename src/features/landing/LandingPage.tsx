import LandingContent from './LandingContent'
import LandingHeader from './LandingHeader'
import SiteFooter from '@/components/SiteFooter'

/** The same for every visitor: it reads no user data and starts no service. */
export default function LandingPage() {
  return (
    <>
      <LandingHeader />
      <main id="hauptinhalt" tabIndex={-1} className="min-h-screen">
        <LandingContent />
      </main>
      <SiteFooter home="/" />
    </>
  )
}
