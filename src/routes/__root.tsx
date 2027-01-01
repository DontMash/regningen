import { baseLocale, cookieName, getLocale, locales } from '@/paraglide/runtime'
import * as m from '@/paraglide/messages'
import { THEME_INIT_SCRIPT } from '@/lib/theme-policy'
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { ErrorPage, NotFoundPage } from '@/components/UnavailablePage'
import StoreDevtools from '../lib/theme-store-devtools'
import TanStackQueryDevtools from '../integrations/tanstack-query/devtools'
import appCss from '../styles.css?url'
import { pwaAssetsHead } from 'virtual:pwa-assets/head'

import type { QueryClient } from '@tanstack/react-query'
import type { DeploymentContext } from '@/lib/deployment-policy'
import { analyticsHead, requireDeploymentPolicy } from '@/lib/deployment-policy'

interface MyRouterContext extends DeploymentContext {
  queryClient: QueryClient
}

// The worker's cached unprefixed entry cannot negotiate a cookie on the server.
// Canonicalize cached slash variants before parsing content; only '/' needs
// language negotiation. Explicit locale URLs retain their chosen language.
const LANGUAGE_ENTRY_SCRIPT = `(function(){var path=location.pathname;while(path.length>1&&path.endsWith('/'))path=path.slice(0,-1);if(path!==location.pathname){location.replace(path+location.search+location.hash);return}if(path!=='/')return;var supported=${JSON.stringify(locales)},fallback=${JSON.stringify(baseLocale)},name=${JSON.stringify(cookieName)}+'=';var saved=document.cookie.split(';').map(function(v){return v.trim()}).find(function(v){return v.indexOf(name)===0});var locale=saved?saved.slice(name.length):'';if(supported.indexOf(locale)<0){locale=(navigator.languages||[navigator.language]).map(function(v){return v.toLowerCase().split('-')[0]}).find(function(v){return supported.indexOf(v)>=0})||fallback}location.replace('/'+locale+location.search+location.hash)})();`

export const Route = createRootRouteWithContext<MyRouterContext>()({
  beforeLoad: ({ serverContext, context }) => ({
    // SSR uses request middleware; hydrated and offline navigation use the
    // serialized policy. Missing hydration/middleware is a contract error.
    visibilityPolicy: requireDeploymentPolicy(serverContext ?? context),
    analyticsPolicy: (serverContext ?? context).analyticsPolicy ?? null,
  }),
  head: ({ matches }) => {
    // The tracker renders only for a configured collector on a published
    // request; previews, staging and foreign origins never receive it.
    const analytics = analyticsHead(matches.at(0)?.context)
    return {
      meta: [
        {
          charSet: 'utf-8',
        },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1',
        },
        {
          title: m.common_unavailable_title(),
        },
        {
          name: 'robots',
          content: 'noindex, follow',
        },
        {
          name: 'theme-color',
          content: '#ec003f',
        },
        {
          name: 'application-name',
          content: 'regningen',
        },
        {
          name: 'apple-mobile-web-app-capable',
          content: 'yes',
        },
        {
          name: 'apple-mobile-web-app-title',
          content: 'regningen',
        },
      ],
      links: [
        {
          rel: 'manifest',
          href: `/manifest-${getLocale()}.webmanifest`,
        },
        ...pwaAssetsHead.links,
        {
          rel: 'icon',
          type: 'image/svg+xml',
          href: '/favicon.svg',
        },
        {
          rel: 'stylesheet',
          href: appCss,
        },
        ...analytics.links,
      ],
      scripts: analytics.scripts,
    }
  },
  shellComponent: RootDocument,
  // Only what fails outside both layouts ends up here. Unknown addresses and
  // failures of an Application page keep the Application's header and footer.
  notFoundComponent: () => (
    <main id="hauptinhalt" className="min-h-screen">
      <NotFoundPage />
    </main>
  ),
  errorComponent: ({ error }) => (
    <main id="hauptinhalt" className="min-h-screen">
      <ErrorPage error={error} />
    </main>
  ),
})

function RootDocument({ children }: { children: React.ReactNode }) {
  const nonce = useRouter().options.ssr?.nonce
  return (
    <html lang={getLocale()} suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: LANGUAGE_ENTRY_SCRIPT }}
        />
        {/* This executes from SSR HTML only. Function serialization can differ
            between Vite's server/client transforms (for example, an inserted
            semicolon); hydration must retain the already-executed server text. */}
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        <HeadContent />
      </head>
      <body className="relative min-h-screen antialiased">
        {children}
        <TanStackDevtools
          config={{
            position: 'bottom-right',
          }}
          plugins={[
            {
              name: 'Tanstack Router',
              render: <TanStackRouterDevtoolsPanel />,
            },
            StoreDevtools,
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}
