import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { getGlobalStartContext } from '@tanstack/react-start'
import type { DeploymentPolicy } from './lib/visibility'
import type { ErrorTrackingPolicy } from './lib/deployment-policy'
import { isLandingPage } from './lib/app-entry'
import { startErrorReporting } from './lib/error-reporting'
import { ErrorPage } from './components/UnavailablePage'
import { requireDeploymentPolicy } from './lib/deployment-policy'
import { routeTree } from './routeTree.gen'
import { deLocalizeUrl, localizeUrl } from './paraglide/runtime'

import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { getContext } from './integrations/tanstack-query/root-provider'

export function getRouter() {
  const context = getContext()
  // Server-only: the client receives both policies through hydrate below.
  const startContext = getGlobalStartContext()

  const router = createTanStackRouter({
    routeTree,
    trailingSlash: 'never',
    rewrite: {
      input: ({ url }) => deLocalizeUrl(url),
      output: ({ url }) => localizeUrl(url),
    },
    ssr: { nonce: startContext?.securityNonce },
    context: {
      ...context,
      // Server requests already have middleware policy. The client must wait
      // for hydrate below before evaluating routes; browser location is not policy.
      visibilityPolicy: startContext?.visibilityPolicy,
      errorTrackingPolicy: startContext?.errorTrackingPolicy ?? null,
    },
    dehydrate: (): {
      visibilityPolicy: DeploymentPolicy
      errorTrackingPolicy: ErrorTrackingPolicy | null
    } => ({
      visibilityPolicy: requireDeploymentPolicy(router.options.context),
      errorTrackingPolicy: router.options.context.errorTrackingPolicy ?? null,
    }),
    hydrate: async (data: {
      visibilityPolicy: DeploymentPolicy
      errorTrackingPolicy: ErrorTrackingPolicy | null
    }) => {
      router.update({
        context: {
          ...router.options.context,
          visibilityPolicy: data.visibilityPolicy,
          errorTrackingPolicy: data.errorTrackingPolicy,
        },
      })
      // Hydration awaits this hook before the initial render commits, so the
      // tracker's global handlers are installed before any render error in the
      // Application. The Landing Page starts without the tracker; entering the
      // Application from there starts it in the layout route.
      if (!import.meta.env.SSR && !isLandingPage(window.location.pathname))
        await startErrorReporting(router.options.context)
    },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    // Rendered in the place of the failing route, inside its layout.
    defaultErrorComponent: ErrorPage,
  })

  setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
