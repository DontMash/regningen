import { createFileRoute } from '@tanstack/react-router'
import { pageHead } from '@/lib/page-head'
import { landingVisibility } from '@/features/landing/visibility'
import LandingPage from '@/features/landing/LandingPage'

export const Route = createFileRoute('/')({
  component: LandingPage,
  head: ({ matches }) => pageHead(landingVisibility, matches),
})
