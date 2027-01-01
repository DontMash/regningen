# Environment configuration

Local development needs no environment file. Application deployment settings are optional and safe by default: no public identity, no proxy trust, and no HSTS.

**t3-env validates configuration; Vite loads local environment files.** Validation does not load files. The same application schema validates the effective build and server-process inputs; these are server/build settings, not browser environment variables. `PUBLIC_` or `VITE_` equivalents are not supported substitutes.

## Application settings

| Input                  | Accepted nonempty value                                                                     | Omitted or empty                                       |
| ---------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `ORIGIN`               | A bare absolute HTTP(S) origin, for example `https://example.com`                           | Effective `undefined`; no public identity, noindex     |
| `TRUST_PROXY`          | Exactly `true` or `false`, converted to a typed boolean                                     | Boolean `false`                                        |
| `HSTS_STAGE`           | Exactly `off`, `one-day`, `one-week`, `one-year`, or `reset`                                | `off`                                                  |
| `ANALYTICS_ORIGIN`     | A bare HTTPS origin of the analytics collector, for example `https://analytics.example.com` | Effective `undefined`; no tracker, unchanged CSP       |
| `ANALYTICS_WEBSITE_ID` | A UUID website ID, for example `efb36734-44d4-4715-9eaf-4da023a5c7eb`                       | Effective `undefined`; no tracker, unchanged CSP       |
| `ERROR_TRACKING_DSN`   | A Sentry-compatible HTTPS DSN, for example `https://<key>@bugsink.example.com/1`            | Effective `undefined`; no error tracker, unchanged CSP |

An empty string selects the same default as an absent input. Other malformed nonempty values are errors, not defaults. In particular, `TRUE`, `1`, whitespace, and unknown strings are not aliases for accepted proxy or HSTS settings.

`ANALYTICS_ORIGIN` and `ANALYTICS_WEBSITE_ID` are optional Umami analytics inputs and must be set together: exactly one nonempty value is an error. They also require a valid `ORIGIN`, because the tracker only renders for a published deployment. The collector origin is accepted only as a bare HTTPS origin without credentials, path, query or fragment, normalized with URL-origin semantics like `ORIGIN`. When both are set, the deployment allows exactly that origin in the CSP `script-src` and `connect-src` directives (script load and collect endpoint only) and renders the deferred tracker `<script src="$ANALYTICS_ORIGIN/script.js" data-website-id="…" data-domains="<ORIGIN host>">` plus a preconnect link in the document head — only on requests whose origin publishes. When both are absent or empty, the CSP and the head are unchanged from an unconfigured deployment. The values are not secrets, but they are deployment inputs: use the same effective values at build and runtime (including as image build arguments), so the prepared-document revision and the served policy agree.

`ERROR_TRACKING_DSN` is the optional Sentry-compatible error tracker input (for example Bugsink): a single DSN of the form `https://<key>@<host>/<project ID>` with a numeric project ID. Only HTTPS is accepted; credentials beyond the public key, paths beyond the project ID, queries, fragments and whitespace are rejected. The DSN key is a public identifier, not a secret, but it is still a deployment input: use the same effective value at build and runtime. The input requires a valid `ORIGIN`, because the error tracker only initializes for a published deployment. When set, the deployment allows exactly the DSN's normalized origin in the CSP `connect-src` directive only (the event-ingestion endpoint; the SDK itself is bundled, so `script-src` is unchanged), and the browser initializes the bundled `@sentry/react` SDK only on requests whose origin publishes. The SDK is configured to send no user identity, cookies, HTTP headers, bodies or URL query parameters, no performance traces, no session replays, and no UI-text breadcrumbs, and tags events with the build's `version@commit` release. When absent or empty, the CSP is unchanged and no errors are reported. Release CI additionally uploads the client build's sourcemaps to the tracker (Bugsink) before packaging, authenticated by a separate CI-only Actions secret `ERROR_TRACKING_AUTH_TOKEN`; this introduces no new runtime input, and the DSN remains the only browser-facing value.

`ORIGIN` accepts only HTTP or HTTPS, with a valid host and optional port. Credentials, non-root paths, queries and fragments (even empty `?` or `#` delimiters), whitespace, and missing schemes are rejected. An optional root slash is accepted. Accepted origins are normalized using URL-origin semantics: `HTTPS://EXAMPLE.COM:443/` becomes `https://example.com`; a non-default port remains part of the effective origin. Canonical identity is never inferred from request hosts, forwarded headers, or browser location.

With no origin, documents remain noindex and advertise no canonical identity or public inventory. A valid origin permits publication only for requests whose normalized public origin matches it. See [public visibility](visibility.md) for discovery and request-level fail-closed behavior.

`TRUST_PROXY=true` is an explicit operational opt-in, not proxy authentication. A trusted reverse proxy must overwrite forwarding headers and the backend must be protected from untrusted direct access. HSTS still requires established public HTTPS; a configured HTTPS origin alone proves nothing about the request protocol. See [browser security and HTTPS deployment](security.md) for these requirements and each HSTS stage's header and rollout/rollback contract.

## Optional local setup

To customize local settings, copy the safe example and edit the copy:

```sh
cp .env.example .env.local
```

The example leaves `ORIGIN` empty, sets `TRUST_PROXY=false`, sets `HSTS_STAGE=off`, and leaves both analytics inputs and the error-tracking DSN empty. Copying it is optional. `.env.example` is tracked but never loaded automatically. Actual `.env` and `.env.*` files are ignored by Git, except for this example.

## Local commands, modes, and precedence

Development, build, and production preview use the same Vite environment-file loading contract. From lowest to highest precedence:

1. `.env`
2. `.env.local`
3. `.env.<mode>`
4. `.env.<mode>.local`
5. Existing shell/process environment

Later sources override earlier sources. Shell values always win, **including an explicitly empty string**. For example, `ORIGIN='' pnpm dev` overrides a nonempty origin in any environment file and selects no public identity. Unprefixed application settings are loaded for server consumers; do not rename them to public client variables.

| Command        | Default mode  | Listener                                   |
| -------------- | ------------- | ------------------------------------------ |
| `pnpm dev`     | `development` | Existing development server on port `3000` |
| `pnpm build`   | `production`  | No listener; produces `.output`            |
| `pnpm preview` | `production`  | Built Node server on `127.0.0.1:4173`      |

Explicit mode selection is supported:

```sh
pnpm dev --mode staging
pnpm build --mode staging
pnpm preview --mode staging
```

Use matching effective settings when building and previewing. `.env.preview` has no special preview precedence; it is a mode-specific file only when selecting `--mode preview`.

Preview requires an existing build and launches `.output/server/index.mjs`, using the same production HTTP and security behavior as direct Node startup. Its supported options are `--host HOST`, `--port PORT`, and `--mode MODE`:

```sh
pnpm preview --host 127.0.0.1 --port 4174 --mode staging
```

Preview uses the requested port strictly: if it is unavailable, the command fails rather than silently choosing another port. It is not Vite's preview server; arbitrary Vite preview flags are not supported.

## Validation and startup failures

Explicitly malformed nonempty application settings fail development startup, the build, preview startup, or direct production startup, as applicable. Runtime validation happens before readiness or serving requests, including static assets; it does not wait for the first rendered page. Errors identify the invalid setting and its accepted form without dumping the process environment.

Absent and empty inputs remain valid. Request-level checks still fail closed for foreign or unverifiable request origins and malformed forwarding information; startup validation does not replace those checks.

## Direct production startup

A directly launched production server **does not automatically load any environment files**, including project `.env` files. Supply the environment through the shell, hosting platform, or process manager:

```sh
ORIGIN=https://example.com TRUST_PROXY=false HSTS_STAGE=off pnpm build
ORIGIN=https://example.com TRUST_PROXY=false HSTS_STAGE=off node .output/server/index.mjs
```

`https://example.com` is a placeholder, not a default: use the actual public origin only for the intended deployment. The example uses direct-request protocol handling; TLS termination requires the trusted-proxy contract before enabling `TRUST_PROXY=true`.

Alternatively, explicitly ask the supported Node runtime to load a deployment-owned file before application validation:

```sh
node --env-file=/path/to/file .output/server/index.mjs
```

Existing shell variables override values in that file, including explicitly empty shell values. Node's explicit environment-file option is separate from the local Vite file-selection contract.

Values loaded inside `pnpm build` are **not inherited by a separately launched server**. Supplying an origin only to the build does not configure runtime identity. Configure both processes deliberately.

## Matching build and runtime settings

Use matching **effective** `ORIGIN`, `TRUST_PROXY`, `HSTS_STAGE`, optional `ANALYTICS_ORIGIN`/`ANALYTICS_WEBSITE_ID`, and optional `ERROR_TRACKING_DSN` at build and runtime. Equivalent omitted, empty, or explicitly defaulted values have the same configuration contribution to the PWA document revision; accepted origin spellings are normalized first.

Changes require a rebuild and a server restart with the intended configuration. The existing PWA document revision includes these effective settings alongside built assets and policy sources, so configuration-only changes refresh prepared offline documents through the normal update flow. A runtime-only change cannot revise an already shipped worker. Restart local commands after changing their environment; no environment hot-reload guarantee is made.

Matching is an operational requirement, **not an artifact lock**: startup does not compare otherwise valid runtime settings to a build manifest. Only the [prerendered Landing Page](visibility.md#prerendered-landing-page) is compared: with other settings than the build's, the server renders it per request instead. This configuration contract does not redesign PWA caching, update postponement/acceptance, or browser-local working data. See [offline visibility updates](visibility.md#offline-content-and-artwork) and [security policy updates](security.md#deployment-inputs-and-cached-updates).

## Production build and PWA integration

`vite.config.ts` keeps the generated Workbox worker and prompted registration.
With installed Nitro `3.0.260610-beta` and vite-plugin-pwa `2.0.0`, PWA's shared-config
`closeBundle` generates workers for multiple environments, after Nitro has already
indexed public-asset metadata. A small compatibility shim suppresses only that
hook and calls the public PWA asset-generator/worker APIs once from Vite's
Nitro-environment `buildStart`, after client/SSR assets and public copying but
before server compilation. Manifest emission remains plugin-owned. There is no
generated-server JavaScript parser or metadata rewriting.

The [upstream integration issue](https://github.com/vite-pwa/vite-plugin-pwa/issues/940)
and [Nitro module documentation](https://nitro.build/docs/modules) are leads, not
proof of released compatibility. The investigated published Nitro
`3.0.260903-beta` also lacks the documented `vite:compile:before` hook; it does not
justify an upgrade. Remove the shim when a released first-class integration
supports this ordering and the production PWA journeys pass without it.

The same `buildStart` ends with everything else that changes public files, since
Nitro records their sizes and validators right after it: release builds stamp
source map debug IDs, and the build stores a Brotli and a gzip version beside
every compressible file (`scripts/compress-files.ts`). The server picks
one by the request's `Accept-Encoding`, with the headers of the original, so the
proxy does not need to compress. The prerendered Landing Page is
stored in the same versions. Pages rendered per request stay uncompressed.

SSR stylesheet publication is independent. Copying emitted SSR CSS into public
assets remains necessary: removing it failed the isolated production tests with
an unavailable stylesheet referenced by SSR HTML, even though an ordinary local
build appeared to contain its CSS. Remove that copy only after exact stylesheet
responses and offline production journeys pass without it.

Offline preparation still eagerly precaches core localized SSR documents and
necessary assets. Runtime navigation caching alone misses unvisited screens; no
static application shell has been established for this SSR application. The
small document inventory (including slash aliases) and content/configuration/
policy-sensitive revision are retained rather than replacing them with a weaker
SemVer key or a larger prerendering adapter; prerendering covers the Landing
Page only. Production tests cover same-version
content, configuration, notices, and policy updates, both-language startup, and
real offline PDFs rather than inspecting the generated revision syntax.

The build wrapper remains for argument forwarding, failure propagation,
shipping `.output/LICENSE`, and prerendering the Landing Page, which needs the
finished server. The localization wrapper remains a direct compile
call using shared options; replacing it with a CLI plus another config re-export
would not remove meaningful responsibility. Preview retains environment loading,
empty-shell precedence, mode/listener selection, and production-entry validation.
Application artwork generation and the stable-origin multi-build test harness
remain application-specific capabilities, not candidates for a larger framework.
No dependency or distributed-license changes accompany this integration change.

## Release and hosting configuration

Production delivery uses the [release PR flow](releasing.md) and [Dokploy deployment contract](deployment.md). These GitHub Actions inputs are automation configuration, not additional browser/application schema settings:

| Location         | Name                                       | Purpose                                                                                                                                                 |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions variable | `RELEASE_APP_ID`                           | Repository-scoped preparation App identifier                                                                                                            |
| Actions secret   | `RELEASE_APP_PRIVATE_KEY`                  | Preparation App private key; trusted `main` execution only                                                                                              |
| Actions variable | `RELEASE_APP_LOGIN`                        | Expected preparation bot login, e.g. `app-slug[bot]`                                                                                                    |
| Actions variable | `PRODUCTION_ORIGIN`                        | Required bare HTTPS public origin for release build `ORIGIN` and `/healthz` observation                                                                 |
| Actions variable | `TRUST_PROXY`                              | Release build's proxy setting; use the application contract above                                                                                       |
| Actions variable | `HSTS_STAGE`                               | Release build's HSTS stage; start with `off`                                                                                                            |
| Actions variable | `ANALYTICS_ORIGIN`, `ANALYTICS_WEBSITE_ID` | Optional analytics collector for the release build and image ENV                                                                                        |
| Actions variable | `ERROR_TRACKING_DSN`                       | Optional error-tracker DSN for the release build, image ENV and sourcemap upload                                                                        |
| Actions secret   | `ERROR_TRACKING_AUTH_TOKEN`                | Bugsink project-bound token with the `debug-files:upload` capability; release-validation sourcemap upload only, never a build argument or runtime input |

Set matching effective application settings in the separately launched Dokploy container: runtime `ORIGIN` corresponds to Actions `PRODUCTION_ORIGIN`; runtime `TRUST_PROXY`, `HSTS_STAGE`, analytics and error-tracking values match their release build settings. If the public address, analytics or error-tracking values differ, the Landing Page is not served prerendered. The workflow observation target is not a runtime identity override. Changing these inputs requires the rebuild/restart discipline above; do not assume an image enforces build/runtime equality.

The release App only prepares PRs and must not have package-publishing or branch-protection bypass permissions. Trusted publication uses its job-scoped `GITHUB_TOKEN`, not a long-lived registry credential. Public GHCR images need no Dokploy pull credential. There is **no Actions Dokploy token or webhook URL**: the generated deployment URL belongs only in administrator-controlled GitHub repository webhook settings and is a secret capability. See the final [operator checklist](deployment.md#operator-checklist-setup-first-release-and-recovery) for setup, package visibility, and recovery.

Release artifact identity is captured at build time from the package/changelog and validated source commit. `/healthz` reports the built version and commit, not a runtime declaration or the newest GitHub release. Development/non-release builds remain usable without fabricated production identity; do not try to relabel an old image through runtime variables.

The CI/container toolchain pins Node through `.node-version` and pnpm through `packageManager` in `package.json`, and uses frozen dependency installation. These are delivery-toolchain controls, not application environment inputs.

## Framework and tooling controls

Listener configuration belongs to Nitro, not the application t3-env schema. For direct Node startup, `NITRO_HOST` and `NITRO_PORT` set the bind host and port; `HOST` and `PORT` are framework aliases. For example:

```sh
NITRO_HOST=127.0.0.1 NITRO_PORT=3000 node .output/server/index.mjs
```

These control where the server listens, not canonical identity or proof of public HTTPS. Local preview defaults and its host/port options are documented above.

`CI` and `VITALS_CALIBRATE` belong to test/tooling configuration, not the application schema. See the [testing guide](testing.md) and [native Lighthouse lab audits](vitals.md) for test execution and explicit report-only calibration.
