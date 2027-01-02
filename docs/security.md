# Browser security and HTTPS deployment

## Repository policy

`src/lib/security-policy.ts` owns the HTTP policies. The Nitro response plugin in `src/server/plugins/security.ts` applies them to application-served documents, discovery, errors, generated assets, and conditional responses without changing their statuses, bodies, MIME types, or caching. Production builds and production-style previews enforce CSP; local `pnpm dev` remains available for development tooling.

| Header                    | Contract                                                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Referrer-Policy           | `no-referrer` everywhere                                                                                                                                                                                                                             |
| X-Content-Type-Options    | `nosniff`, alongside correct resource MIME types                                                                                                                                                                                                     |
| X-Frame-Options           | `DENY`, including same-origin parents                                                                                                                                                                                                                |
| Content-Security-Policy   | Enforced same-origin resource policy; no script eval or unauthorized inline execution; only the optional configured analytics collector origin is allowed in `script-src`/`connect-src`, and the optional error tracker origin in `connect-src` only |
| Permissions-Policy        | `camera=(), microphone=(), geolocation=()`                                                                                                                                                                                                           |
| Strict-Transport-Security | Explicit host-only rollout, only on established public HTTPS                                                                                                                                                                                         |

CSP denies objects, child frames, and inbound framing; base URLs and form destinations are restricted to the same origin. No reporting endpoint or background security telemetry is configured. The third-party resource permissions are the optional, deployment-configured collectors (see [environment configuration](configuration.md)): the analytics collector (`ANALYTICS_ORIGIN`), when configured, is allowed in `script-src` and `connect-src` only, and its deferred tracker renders in the document head only on published requests, restricted by `data-domains` to the canonical origin's host; the error tracker (`ERROR_TRACKING_DSN`), when configured, is allowed in `connect-src` only — its bundled SDK sends error envelopes to that origin, and it initializes only on published requests. When unconfigured, the CSP is unchanged. External hyperlinks remain navigations, not permission to load third-party resources.

Start middleware creates a cryptographically random 192-bit nonce per fresh production render. The matching CSP header and router `ssr.nonce` authorize the handwritten theme bootstrap, hydration/streaming scripts, head scripts, and style elements. Router recovers the original nonce from its CSP meta tag during hydration; Base UI receives it through `CSPProvider` for its scripts, while its style elements are turned off and `src/styles.css` contains their rules. JSON-LD is encoded as native head scripts because the installed router's JSON-LD meta helper does not propagate its nonce. HTML with a nonce remains `private, no-store`; do not put nonce-bearing documents in a shared CDN cache.

The sole inline concession is `style-src-attr 'unsafe-inline'`, for existing server-rendered component styles, popup positioning, and theme color-scheme styling. Style elements still require a nonce or same-origin stylesheet. This concession does not permit inline scripts or event handlers. Zod uses its supported `jitless` interpreter before schemas are constructed, avoiding even caught eval violations. Vite emits font/artwork files instead of data URLs. PDF and JSON Blob downloads work without adding `blob:` to script/default sources.

`/sw.js` receives its own CSP response header: same-origin scripts/imports and connections, with no nonce, eval, or inline script permission. The document's `worker-src` alone would not protect worker execution. Workbox caches each prepared HTML response with its original headers and nonce. Offline reuse of that complete origin-local response is intentional; fresh network renders never share a deployment-wide nonce.

A nonce in a stored file would never change. The CSP of stored documents therefore authorizes the SHA-256 hashes of their own inline scripts, and contains no nonce. These are the entry document of the installed app (`/app-entry.html`, see [visibility](visibility.md#offline-content-and-artwork)) and the [prerendered Landing Page](visibility.md#prerendered-landing-page). Everything else in their policy is the same as on every page.

A document keeps its policy while the router changes pages. Whoever enters the Application from the prerendered Landing Page uses it under that policy, without a nonce. It therefore already allows the error tracker, which only the Application uses, and no Application page may depend on a nonce for elements that it adds in the browser.

The database worker script (`/assets/database.worker-*.js`) also receives its own CSP response header: the document policy plus `'wasm-unsafe-eval'` in `script-src`, which SQLite's WebAssembly build needs to compile. It permits compiling WebAssembly, not JavaScript eval. Documents and every other response keep the policy without it; `isDatabaseWorker()` in `src/lib/security-policy.ts` decides which response gets it. See [the SQLite decision](adr/0001-sqlite-in-the-browser.md).

## Deployment inputs and cached updates

See [environment configuration](configuration.md) for accepted inputs, t3-env validation, local file loading, and explicit production injection. Absent or empty settings retain safe defaults; explicitly malformed nonempty settings fail development/build/server startup before readiness instead of silently selecting fallback policy.

Use the same effective validated `ORIGIN`, `TRUST_PROXY`, `HSTS_STAGE`, optional `ANALYTICS_ORIGIN`/`ANALYTICS_WEBSITE_ID`, and optional `ERROR_TRACKING_DSN` values at **build and runtime**. Prepared-document revisions include built assets, the security/proxy policy source, and these deployment inputs. A policy-only change therefore prepares new documents through the existing worker update flow even without a version or visible-content change. Rebuild and restart when changing policy or configuration; a runtime-only change cannot revise an already shipped worker. A separately launched server does not inherit the build's environment. Matching is an operational requirement, not an artifact lock.

Disconnected clients keep the policy they previously received. Postponing updates keeps the old complete response while its worker remains active. Normal browser lifecycle activation after old clients close, and another tab's accepted update, still apply; there is no new cross-tab veto or update protocol. Existing unsaved-change guards and per-tab Invoice Draft recovery remain in place. Security deployment does not reset user data, delete unrelated caches, or erase downloaded files.

Public protocol uses the **same** `src/lib/public-request.ts` contract as visibility. `ORIGIN=https://…` is not evidence that a request used HTTPS. `TRUST_PROXY` accepts exactly `true` or `false`, yielding a typed boolean; absent or empty defaults to `false`, and other nonempty values fail validation. Opting in requires a protected backend and a trusted proxy that overwrites both `X-Forwarded-Host` and `X-Forwarded-Proto` with one sanitized host and `http` or `https`. Lists, missing counterparts, empty values, or malformed values cannot establish HTTPS. Do not expose the trusted backend directly. See [visibility deployment](visibility.md).

## HSTS rollout and rollback

Leave HSTS off until public HTTPS prerequisites are verified. HSTS does not issue or renew certificates: Let's Encrypt provides the certificate independently.

| `HSTS_STAGE`           | HTTPS response                                   |
| ---------------------- | ------------------------------------------------ |
| unset, empty, or `off` | Header omitted; not yet enabled                  |
| `one-day`              | `max-age=86400`                                  |
| `one-week`             | `max-age=604800`                                 |
| `one-year`             | `max-age=31536000`                               |
| `reset`                | `max-age=0` to clear a previously learned policy |

Unknown nonempty stage values fail configuration validation before startup; only absent, empty, or `off` selects the disabled default. With accepted settings, request-level HTTPS verification still fails closed by omitting HSTS when public HTTPS cannot be established. No stage includes `includeSubDomains` or `preload`. Promotion is an explicit build/deployment action, never a timer: observe one day for at least one day, then one week for at least one week before considering one year. Record observations and recheck certificate-renewal arrangements before each promotion.

Each received HSTS header refreshes the browser's remembered duration. During that period the browser upgrades future HTTP navigations and certificate failures become hard connection failures. Maintain HTTP-to-HTTPS redirection for first visits: without preloading, HSTS cannot protect an initial insecure visit before the policy is learned.

Omitting the header does **not** clear an existing browser policy. Roll back with `HSTS_STAGE=reset`, rebuilt and deployed over functioning, valid HTTPS; keep HTTPS working throughout rollback and while clients may still remember an older duration. Offline clients cannot immediately receive rollback or protection updates.

## Footer attribution

Only the **soren** credit navigates to `https://www.soren.codes/?utm_source=regningen&utm_medium=referral`. Parameters are fixed, never derived from routes, incoming queries, identities, or browser-local data. The new tab retains `noopener noreferrer`; global referrer suppression is not relaxed. Impressum and Datenschutz remain untagged. Rendering the footer sends no analytics or attribution request. Compatible destination analytics may interpret the parameters; destination configuration/ingestion is not guaranteed here.

## Public HTTPS deployment checklist

Local production tests prove application behavior, **not successful public deployment**. Complete and record these checks at the actual endpoint:

1. Resolve the intended public hostname and verify the deployed application over HTTPS with a valid Let's Encrypt certificate, correct hostname/chain, and expiry. Planning could not resolve the documented hostname; do not treat that historical observation as a current outage diagnosis.
2. Verify automated renewal configuration, a successful dry-run/test, monitoring, and operational ownership. Keep HTTPS available during rollout and rollback.
3. Verify first-visit HTTP-to-HTTPS redirection, preserving paths as intended. Confirm the actual proxy contract, overwritten forwarding headers, and blocked direct backend access before enabling `TRUST_PROXY=true`.
4. Inspect public GET responses for `/`, `/de`, `/invoice`, `/app-entry.html`, a safe unknown URL, discovery, `/sw.js`, manifest, and representative scripts/styles/fonts/images. Verify headers, MIME types, actual statuses and cache behavior, including validators. Ensure `/sw.js` retains `no-cache, no-store, must-revalidate` and documents retain `private, no-store`, except the prerendered Landing Page with `private, no-cache`. If `/de` has a nonce at the public address, build and runtime settings differ.
5. Check CDN/proxy-served assets and independently generated error/redirect responses separately. Application hooks cannot protect bytes served outside Nitro. Configure those layers where needed; eliminate duplicate/conflicting CSPs and prevent shared caching of HTML.
6. On HTTPS Chromium desktop/Android and Safari/WebKit macOS/iOS/iPadOS, check initial/system theme, menus/dialogs, profile JSON export/import and explicit save, actual PDF contents/downloads, installation/artwork/standalone launch, prepared offline startup/navigation, update postponement/acceptance, and optional notifications. Denial/revocation/failure must not stop downloads; iOS notification prerequisites and OS delivery need real-device checks.
7. Only after prerequisites pass, build/deploy `HSTS_STAGE=one-day`. Record the date and observations. Explicitly promote to `one-week`, then `one-year` after the observation periods and readiness checks above. Never add subdomain/preload commitments incidentally.
8. Optionally use [SecurityHeaders](https://securityheaders.com/faq/) as a diagnostic of delivered response configuration. A scanner grade is not a security audit, penetration test, TLS-renewal guarantee, privacy/legal assessment, or proof that all browser-local data is secure.

## Automated evidence and references

Normal `pnpm test:e2e` includes isolated real Nitro HTTP/browser acceptance in `tests/e2e/security-headers.spec.ts` and `tests/e2e/pwa.spec.ts`. Chromium observes successful journeys from initial document loading, with separate deliberately blocked probes; downloads are inspected as files. Controlled loopback proxy headers prove HSTS response selection, **not** TLS negotiation, browser HSTS persistence, certificates, or renewal. No dedicated cross-browser platform or external collector is introduced.

- [OWASP security response headers](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html) and [CSP](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html)
- [MDN HSTS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security) and [worker CSP](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers#content_security_policy)
- [Base UI CSPProvider](https://base-ui.com/react/utils/csp-provider) and [TanStack SSR styling/nonces](https://tanstack.com/start/latest/docs/framework/react/guide/css-styling)
