# Public visibility and deployment

`/de` and `/en` are the German and English **Landing Page**: the same for every visitor, without any browser-local data. Unprefixed entry negotiates remembered preference, browser language, then German and redirects to the localized page. An explicit language URL always wins. Entering the Application is explicit: **Rechnung erstellen / Create invoice** is a link to the Invoice page, which points to profile setup when the Business Profile is missing or incomplete. The Application's database, service worker, release notes and error tracker start only there; see [ADR 0002](adr/0002-landing-page-and-application-in-one-project.md). The Invoice editor and settings remain navigable but are explicitly noindex. Visibility information never uses browser-local working data.

## Runtime configuration

See [environment configuration](configuration.md) for the authoritative t3-env validation contract, optional example file, local loading order, modes, and explicit production startup. Set build and server-runtime `ORIGIN=https://regningen.soren.codes` only for that intended public deployment. This is the authoritative absolute bare HTTP(S) origin, not a page URL or incoming-host fallback. An optional root slash is accepted; accepted origins normalize host casing and default ports. An absent or empty origin is valid and resolves to `undefined`: no canonical identity or public inventory, with documents noindex. Explicitly malformed nonempty values, including credentials, non-root paths, queries, and fragments, fail development/build/server startup before readiness rather than leave a running fallback deployment. The server must receive the variable; `PUBLIC_`/`VITE_` variables are not substitutes.

Only requests whose normalized public origin matches `ORIGIN` may publish. Scheme, host and effective port matter; route paths and tracking queries do not. Development, previews and staging must have different public origins. Same-origin upstream previews and path-based previews are outside this contract.

`TRUST_PROXY` accepts exactly `true` or `false` and becomes a typed boolean; absent or empty means `false`. Any other nonempty value fails configuration validation. Direct deployments use the request origin without trusting forwarded protocol or host headers. Behind TLS termination, explicitly opt in and configure the trusted reverse proxy to overwrite `X-Forwarded-Host` and `X-Forwarded-Proto` with the single public host (including a non-default port) and `http` or `https` protocol. Do not append untrusted client header values. Prevent untrusted direct access to the backend. Opting in does not authenticate proxies or sanitize their inputs for you. Unknown, malformed, ambiguous or incomplete origin information cannot enable publication.

HTML rendered per request, discovery responses, and negotiated language redirects use `Cache-Control: private, no-store` to prevent shared-cache policy leakage. The [prerendered Landing Page](#prerendered-landing-page) uses `private, no-cache`: browsers may store it, but check for a newer one on each visit. Language redirects also vary on Cookie and Accept-Language. A CDN/reverse proxy must honor this or isolate responses by public scheme/host/port and proxy configuration; never reuse an indexable production document on another origin. The service worker's origin-local prepared offline documents are intentional, not shared CDN caches.

## Prerendered Landing Page

With an `ORIGIN`, `pnpm build` ends by storing `/de` and `/en` as the finished server renders them for that address (`scripts/prerender-landing-page.ts`), together with compressed versions. Without one nothing is stored, and a page that does not render as indexable fails the build. The files are in `.output/server/prerendered`, not among the public files: `src/server/prerendered-pages.ts` sends them only if the request arrives under `ORIGIN` and the server's `ORIGIN`, `ANALYTICS_ORIGIN`, `ANALYTICS_WEBSITE_ID` and `ERROR_TRACKING_DSN` equal the build's. Every other request, such as from a preview or a copy on another address, is rendered as it arrives and follows the noindex rules above. Queries make no difference. Anything else that the Landing Page's HTML should depend on must be added to that comparison.

## Head and discovery

Small declarations beside their owning features feed native router head management and a lightweight discovery catalog. Shared defaults include `noIndex: false`; application pages override it to true. A registered future real page needs no second publication switch. Canonical page paths have explicit language prefixes and translated segments: `/de` / `/en`, `/de/rechnung` / `/en/invoice`, `/de/einstellungen` / `/en/settings`, `/de/einstellungen/profil` / `/en/settings/profile`, and `/de/einstellungen/rechnungen` / `/en/settings/invoices`. A shared mapping drives Paraglide's single internal route tree and the offline document inventory. Trailing-slash compatibility does not create additional advertised pages.

On matching production requests, `/robots.txt` allows crawling and points to `/sitemap.xml`. The sitemap and `/llms.txt` advertise only eligible canonical pages, currently `/de` and `/en`. No invented freshness dates are emitted. Both Landing Page languages have self-canonicals and reciprocal `de` and `en` alternatives; `x-default` points to the German Landing Page. Genuine future translations must declare an equivalent translation group and self-canonical path. Excluded variants cannot be a fallback. Structured data describes the website, landing page, and browser application, not private working screens.

Foreign or unverifiable requests remain crawlable, with noindex in HTML and `X-Robots-Tag`. Real pages retain production canonicals when a canonical origin is configured, but omit promotional schema and language alternatives. Robots omits the sitemap; sitemap and guide return actual 404 responses. Noindex and robots are discovery directives, not access controls or privacy protections. The agent guide is neither crawler permission nor an AI-training opt-out.

## Offline content and artwork

The resolved non-secret origin/publication policy is serialized with the server-rendered router state and retained across hydration and client navigation, including prepared offline routes. Client head evaluation never guesses publication from browser location or requires a server call. Discovery endpoints are not precached as public documents. The Application's pages are prepared in both languages. Explicit language URLs bypass language detection; cached trailing-slash variants canonicalize before page content is parsed.

The Landing Page is never prepared, so that it is never outdated: the service worker fetches it from the network, and redirects to the Invoice page in the same language if that fails. Its code is stored with the rest, so the Application's footer link also works offline; it then shows the Landing Page of the running version.

Addresses without a language are answered by a small prepared entry document, `/app-entry.html` (`src/lib/app-entry.ts`). It has no content and only forwards, keeping query and fragment, in the remembered language, then the browser's, then German:

| Address                                      | Installed app | Browser tab                                           |
| -------------------------------------------- | ------------- | ----------------------------------------------------- |
| `/invoice`, the manifest's `start_url`       | Invoice page  | Invoice page                                          |
| `/`, where earlier installations still start | Invoice page  | Landing Page, which offline leads to the Invoice page |

Localized manifests retain the same application identity (`id` `/`, scope `/`) and start address. An app installed before this entry document existed, whose service worker the browser has removed since, opens the Landing Page once when online.

The existing service-worker document revision includes built client/server assets, the security/proxy policy source, and the build's effective validated `ORIGIN`, `TRUST_PROXY`, `HSTS_STAGE`, optional `ANALYTICS_ORIGIN`/`ANALYTICS_WEBSITE_ID`, and optional `ERROR_TRACKING_DSN` values. When changing deployment configuration, rebuild and restart with matching effective runtime settings; normal update acceptance refreshes cached documents. A separate server invocation does not inherit the build's environment. Matching is an operational requirement, not an artifact lock or a new update protocol. Do not change runtime identity while retaining an old worker indefinitely. Landing copy and page declarations affect built asset hashes, including same-version content updates.

`public/social-preview.png` and `public/social-preview-en.png` are German and English 1200×630 images using fictional data. Regenerate both with `pnpm i18n:compile && node scripts/generate-social-preview.mjs` (requires the installed Playwright Chromium). Its artwork is static and anonymously fetchable; pages can override image information in their own declaration.

See [browser security and HTTPS deployment](security.md) for the shared proxy contract, CSP authorization, HSTS rollout, and policy-only offline updates.

Tests prove delivered HTML, HTTP contracts, browser navigation and offline updates. They do not prove actual search indexing, rich results, social-platform cache refresh timing, ranking, or agent uptake.
