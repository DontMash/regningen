import { QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import type { RouteComponent } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { Toaster } from '@/components/ui/toast'
import { getQueryClient } from '@/integrations/tanstack-query/query-client'

type TestPath =
  | '/'
  | '/settings/profile'
  | '/settings/invoices'
  | '/settings'
  | '/invoice'
  | '/invoices'
  | `/invoices/${string}`

const disposeHistories: Array<() => void> = []

/** The app's browser client, emptied per render so module-level compositions read this test's cache. */
function createTestQueryClient() {
  const queryClient = getQueryClient()
  queryClient.clear()
  queryClient.setDefaultOptions({
    queries: { retry: false },
    mutations: { retry: false },
  })
  return queryClient
}

function destinationPage(title: string) {
  return function DestinationPage() {
    return <h1>{title}</h1>
  }
}

export async function renderAtRoute(path: TestPath, page: RouteComponent) {
  const queryClient = createTestQueryClient()
  const rootRoute = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <Outlet />
        <Toaster />
      </QueryClientProvider>
    ),
  })
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: path === '/' ? page : destinationPage('Startseite geöffnet'),
  })
  const profileRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/profile',
    component:
      path === '/settings/profile'
        ? page
        : destinationPage('Profilseite geöffnet'),
  })
  const invoiceSettingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings/invoices',
    component:
      path === '/settings/invoices'
        ? page
        : destinationPage('Rechnungseinstellungen geöffnet'),
  })
  const invoiceRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/invoice',
    component:
      path === '/invoice' ? page : destinationPage('Rechnungsseite geöffnet'),
  })
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    component:
      path === '/settings'
        ? page
        : destinationPage('Allgemeine Einstellungen geöffnet'),
  })
  const invoicesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/invoices',
    component:
      path === '/invoices' ? page : destinationPage('Archivseite geöffnet'),
  })
  const invoiceDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/invoices/$number',
    component: path.startsWith('/invoices/')
      ? page
      : destinationPage('Rechnungsdetail geöffnet'),
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      homeRoute,
      profileRoute,
      invoiceSettingsRoute,
      settingsRoute,
      invoiceRoute,
      invoicesRoute,
      invoiceDetailRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  disposeHistories.push(() => router.history.destroy())

  await router.load()
  return render(<RouterProvider router={router} />)
}

export function disposeTestRouters() {
  disposeHistories.splice(0).forEach((dispose) => dispose())
  getQueryClient().clear()
}
