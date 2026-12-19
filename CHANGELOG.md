# Changelog

## v1.3.0

[compare changes](https://github.com/DontMash/regningen/compare/v1.2.1...v1.3.0)

### 🚀 Enhancements

- **ui:** Consistency and novice-UX pass across shell, settings, invoicing ([a9bb4fa](https://github.com/DontMash/regningen/commit/a9bb4fa))
- **invoicing:** Add invoice archive with versions, trash, and detail view ([1d72d08](https://github.com/DontMash/regningen/commit/1d72d08))
- **invoicing:** Mark archived versions issued once a PDF exists ([6e87371](https://github.com/DontMash/regningen/commit/6e87371))
- **pwa:** Open archived invoice details offline ([bcbb964](https://github.com/DontMash/regningen/commit/bcbb964))
- **invoicing:** Show skeletons while invoicing pages load ([cb7a81c](https://github.com/DontMash/regningen/commit/cb7a81c))
- **invoicing:** Print invoices from mobile devices via the share menu ([4fda403](https://github.com/DontMash/regningen/commit/4fda403))
- **invoicing:** Back up and restore the invoice archive and all app data ([877c281](https://github.com/DontMash/regningen/commit/877c281))
- **settings:** Group invoice settings on their own settings page ([c23c57f](https://github.com/DontMash/regningen/commit/c23c57f))

### 🩹 Fixes

- **invoicing:** Stop treating the suggested number as working data ([bfee62c](https://github.com/DontMash/regningen/commit/bfee62c))
- **invoicing:** Save, not create, after restoring a trashed number ([0d7236f](https://github.com/DontMash/regningen/commit/0d7236f))
- **invoicing:** Keep profile versions on delete and archive the validated one ([ec2e717](https://github.com/DontMash/regningen/commit/ec2e717))
- **invoicing:** Explain failed archive downloads in the interface language ([fbeaaba](https://github.com/DontMash/regningen/commit/fbeaaba))
- **invoicing:** Offer only restore and permanent deletion in the trash ([4c3e03a](https://github.com/DontMash/regningen/commit/4c3e03a))
- **invoicing:** Report archive failures from app-state, never defects ([8ed00b3](https://github.com/DontMash/regningen/commit/8ed00b3))
- **invoicing:** Leave archive navigation to the global navigation ([cc853c3](https://github.com/DontMash/regningen/commit/cc853c3))
- **invoicing:** Re-download archived invoices in the current language ([0bb4163](https://github.com/DontMash/regningen/commit/0bb4163))
- **invoicing:** Keep the loading area's busy state visible to screen readers ([c41a346](https://github.com/DontMash/regningen/commit/c41a346))
- **invoicing:** Report Full Backup imports when the language switch stays ([495e823](https://github.com/DontMash/regningen/commit/495e823))
- **test:** Give unit tests room on a slow CI runner ([8482b18](https://github.com/DontMash/regningen/commit/8482b18))
- **e2e:** Give browser journeys room on the CI runner ([5cb95c3](https://github.com/DontMash/regningen/commit/5cb95c3))
- **e2e:** Compile translations before the browser suite ([5b0ef96](https://github.com/DontMash/regningen/commit/5b0ef96))

### 💅 Refactors

- **invoicing:** Drop comments that narrate or contradict the code ([f2ec17b](https://github.com/DontMash/regningen/commit/f2ec17b))
- **build:** Name the route-parameter filter for SSR documents ([e89eb22](https://github.com/DontMash/regningen/commit/e89eb22))
- **invoicing:** Share the profile envelope generation check ([37e82aa](https://github.com/DontMash/regningen/commit/37e82aa))
- **invoicing:** Name the hook that syncs the next invoice number ([0a291ad](https://github.com/DontMash/regningen/commit/0a291ad))
- **invoicing:** Name generation outcomes and the archive-only action ([62a1e2b](https://github.com/DontMash/regningen/commit/62a1e2b))
- **invoicing:** Move the fresh-draft guard into editor state ([4e3037b](https://github.com/DontMash/regningen/commit/4e3037b))
- **invoicing:** Build archive pages from shared UI pieces ([5ba4e84](https://github.com/DontMash/regningen/commit/5ba4e84))
- **invoicing:** Keep archive pages on app-state operations ([caf7c1a](https://github.com/DontMash/regningen/commit/caf7c1a))
- **invoicing:** Validate, archive and render as separate steps ([600e6bb](https://github.com/DontMash/regningen/commit/600e6bb))
- **invoicing:** Remove duplicated archive and generation logic ([d9dbbfa](https://github.com/DontMash/regningen/commit/d9dbbfa))
- **invoicing:** Reach archive rules through the archive interface ([0b7c0d9](https://github.com/DontMash/regningen/commit/0b7c0d9))
- **invoicing:** Keep PDF delivery in app-state, not the dialog ([b3457d1](https://github.com/DontMash/regningen/commit/b3457d1))

### 📖 Documentation

- **glossary:** Name profile versions and the issued state ([d4c27a5](https://github.com/DontMash/regningen/commit/d4c27a5))
- **agents:** Let verification fix formatting and lint issues ([7c86308](https://github.com/DontMash/regningen/commit/7c86308))

### 📦 Build

- Read Node and pnpm versions from one place each ([e892f32](https://github.com/DontMash/regningen/commit/e892f32))

### 🏡 Chore

- Update skills ([5ace7fb](https://github.com/DontMash/regningen/commit/5ace7fb))
- Ignore Claude Code worktrees ([255df4e](https://github.com/DontMash/regningen/commit/255df4e))
- **release:** V1.3.0 ([0287d88](https://github.com/DontMash/regningen/commit/0287d88))
- Lint only what git tracks ([2b29c5b](https://github.com/DontMash/regningen/commit/2b29c5b))
- **release:** Withdraw the unpublished v1.3.0 bump ([6323c47](https://github.com/DontMash/regningen/commit/6323c47))

### ✅ Tests

- **e2e:** Keep isolated dev deployments out of the shared Vite cache ([2fe82d6](https://github.com/DontMash/regningen/commit/2fe82d6))
- **e2e:** Follow the editor reset after create in the PWA suite ([cff2028](https://github.com/DontMash/regningen/commit/cff2028))
- **invoicing:** Drive archive tests through robots and shared scenarios ([c0b302e](https://github.com/DontMash/regningen/commit/c0b302e))
- **invoicing:** Cover the detail download in the current language ([6dbd3a0](https://github.com/DontMash/regningen/commit/6dbd3a0))

### 🤖 CI

- Run the browser suite on every PR and every commit on main ([a1624fe](https://github.com/DontMash/regningen/commit/a1624fe))
- Run the browser suite only for the release PR and main ([bf89dde](https://github.com/DontMash/regningen/commit/bf89dde))

### ❤️ Contributors

- Sören Maschmann <soeren@maschmann.online>

## v1.2.1

[compare changes](https://github.com/DontMash/regningen/compare/v1.2.0...v1.2.1)

### 🩹 Fixes

- **ci:** Run GitHub Actions on Node 24 runtimes ([1db97c5](https://github.com/DontMash/regningen/commit/1db97c5))
- **invoicing:** Rename shadowed taxIdentifiersMissing binding ([30cdf4f](https://github.com/DontMash/regningen/commit/30cdf4f))

### ✅ Tests

- **e2e:** Widen dialog and PDF wait timeouts for loaded CI runners ([2c5acc8](https://github.com/DontMash/regningen/commit/2c5acc8))

### ❤️ Contributors

- Sören Maschmann <soeren@maschmann.online>

## v1.2.0

[compare changes](https://github.com/DontMash/regningen/compare/v1.1.1...v1.2.0)

### 🚀 Enhancements

- Add optional Umami analytics collector ([133493f](https://github.com/DontMash/regningen/commit/133493f))
- Add optional Sentry-compatible error tracker ([4aa0af9](https://github.com/DontMash/regningen/commit/4aa0af9))
- Upload release sourcemaps to the error tracker in CI ([bbe4f2c](https://github.com/DontMash/regningen/commit/bbe4f2c))

### ❤️ Contributors

- Sören Maschmann <soeren@maschmann.online>

## v1.1.1

[compare changes](https://github.com/DontMash/regningen/compare/v1.1.0...v1.1.1)

### 🩹 Fixes

- **release:** Accept gh's app/ bot login when refreshing the release PR ([#9](https://github.com/DontMash/regningen/pull/9))

### ✅ Tests

- **e2e:** Derive release-note version expectations from bundled release data ([93129ea](https://github.com/DontMash/regningen/commit/93129ea))

### ❤️ Contributors

- Sören Maschmann ([@DontMash](https://github.com/DontMash))

## v1.1.0

[compare changes](https://github.com/DontMash/regningen/compare/v1.0.0...v1.1.0)

### 🚀 Enhancements

- **ui:** Add footer legal links ([2891d19](https://github.com/DontMash/regningen/commit/2891d19))
- **pwa:** Add installable offline invoicing with safe updates ([e779f0e](https://github.com/DontMash/regningen/commit/e779f0e))
- **pwa:** Adopt plugin updates and autosave Invoice Drafts ([7f433bb](https://github.com/DontMash/regningen/commit/7f433bb))
- **invoicing:** Move PDF export to the invoice summary ([094e5b6](https://github.com/DontMash/regningen/commit/094e5b6))
- **settings:** Centralize preferences and explicit profile saving ([2bb5130](https://github.com/DontMash/regningen/commit/2bb5130))
- **ui:** Add responsive header navigation ([1728337](https://github.com/DontMash/regningen/commit/1728337))
- **visibility:** Add public landing page and origin-aware discovery ([fffb156](https://github.com/DontMash/regningen/commit/fffb156))
- **security:** Enforce browser policies and private attribution ([15cdc05](https://github.com/DontMash/regningen/commit/15cdc05))
- **config:** Validate deployment inputs and unify env loading ([943922b](https://github.com/DontMash/regningen/commit/943922b))
- **i18n:** Add German and English invoice workflows ([51cb5b4](https://github.com/DontMash/regningen/commit/51cb5b4))
- **ui:** Add Ko-fi support link to footer ([4e8accc](https://github.com/DontMash/regningen/commit/4e8accc))
- **licensing:** Add AGPL grant and build-local license notices ([c252f30](https://github.com/DontMash/regningen/commit/c252f30))
- **i18n:** Add German and English invoice workflows ([3458f43](https://github.com/DontMash/regningen/commit/3458f43))
- Link project source from footer and license page ([19713ab](https://github.com/DontMash/regningen/commit/19713ab))
- Add gated Actions releases and Dokploy image deployment ([e02b2a4](https://github.com/DontMash/regningen/commit/e02b2a4))

### 🩹 Fixes

- Update content layout ([cc1cab1](https://github.com/DontMash/regningen/commit/cc1cab1))
- **settings:** Preserve native license disclosure during hydration ([308b3f8](https://github.com/DontMash/regningen/commit/308b3f8))
- **ui:** Stabilize toast layout and browser verification ([5899814](https://github.com/DontMash/regningen/commit/5899814))
- **appearance:** Keep session choices coherent when storage fails ([d932a54](https://github.com/DontMash/regningen/commit/d932a54))
- **appearance:** Integrate session-first theme selection ([2534f7a](https://github.com/DontMash/regningen/commit/2534f7a))
- **invoicing:** Restore calendar keyboard focus and selection ([00235f0](https://github.com/DontMash/regningen/commit/00235f0))
- **visibility:** Establish typed deployment route context ([f9e76c8](https://github.com/DontMash/regningen/commit/f9e76c8))
- **vitals:** Declare test-owned indexability expectations ([f5a3fc1](https://github.com/DontMash/regningen/commit/f5a3fc1))
- **a11y:** Make field guidance keyboard accessible and associated ([61b9b71](https://github.com/DontMash/regningen/commit/61b9b71))
- **vitals:** Integrate explicit indexability expectations ([1d1e3ef](https://github.com/DontMash/regningen/commit/1d1e3ef))
- **invoicing:** Integrate actual calendar keyboard focus ([a1f580e](https://github.com/DontMash/regningen/commit/a1f580e))
- **invoicing:** Validate document generation before PDF rendering ([746bd34](https://github.com/DontMash/regningen/commit/746bd34))
- **visibility:** Integrate typed deployment route context ([ffd0f7d](https://github.com/DontMash/regningen/commit/ffd0f7d))
- **invoicing:** Reject obsolete profile backup imports ([b87f8f5](https://github.com/DontMash/regningen/commit/b87f8f5))
- **invoicing:** Integrate validated document generation ([f64ad73](https://github.com/DontMash/regningen/commit/f64ad73))
- **invoicing:** Integrate profile import lifecycle ([e47f2c6](https://github.com/DontMash/regningen/commit/e47f2c6))
- **a11y:** Integrate accessible field guidance ([b6d06f8](https://github.com/DontMash/regningen/commit/b6d06f8))
- Finish standards review lifecycle and failure corrections ([6b77ffb](https://github.com/DontMash/regningen/commit/6b77ffb))
- Integrate final standards review corrections ([173ab84](https://github.com/DontMash/regningen/commit/173ab84))
- **ci:** Check out the repository before using the local setup action ([21ccea7](https://github.com/DontMash/regningen/commit/21ccea7))
- **ci:** Pass node path and probe to the offline inner shell correctly ([23c566d](https://github.com/DontMash/regningen/commit/23c566d))
- **ci:** Format generated changelog and run Validate once per change ([2944f4d](https://github.com/DontMash/regningen/commit/2944f4d))
- **release:** Stage the formatted changelog before amending the release commit ([939d45d](https://github.com/DontMash/regningen/commit/939d45d))

### 💅 Refactors

- **licensing:** Simplify Settings and accompanying notices ([9f60ba4](https://github.com/DontMash/regningen/commit/9f60ba4))
- **release-notes:** Supply acknowledgment persistence ([bc311e4](https://github.com/DontMash/regningen/commit/bc311e4))
- **release-notes:** Integrate supplied acknowledgment persistence ([40ec4d9](https://github.com/DontMash/regningen/commit/40ec4d9))
- **invoicing:** Isolate business validation from packages ([e88b7d8](https://github.com/DontMash/regningen/commit/e88b7d8))
- **invoicing:** Supply draft persistence and recovery ([ccd1ad2](https://github.com/DontMash/regningen/commit/ccd1ad2))
- **invoicing:** Integrate independent business validation ([ba760b2](https://github.com/DontMash/regningen/commit/ba760b2))
- **invoicing:** Integrate supplied draft persistence ([7e36af4](https://github.com/DontMash/regningen/commit/7e36af4))
- **invoicing:** Centralize position editing decisions ([c068126](https://github.com/DontMash/regningen/commit/c068126))
- **invoicing:** Make profile operations authoritative ([634d782](https://github.com/DontMash/regningen/commit/634d782))
- **invoicing:** Integrate authoritative profile operations ([514643e](https://github.com/DontMash/regningen/commit/514643e))
- **invoicing:** Integrate position editing decisions ([a659d93](https://github.com/DontMash/regningen/commit/a659d93))
- **invoicing:** Use one authoritative invoice draft ([055b8d3](https://github.com/DontMash/regningen/commit/055b8d3))
- **invoicing:** Integrate authoritative invoice draft ([2eb8a70](https://github.com/DontMash/regningen/commit/2eb8a70))
- **architecture:** Retire adapters and guard dependency boundaries ([a367457](https://github.com/DontMash/regningen/commit/a367457))
- Integrate adapter retirement and dependency boundaries ([86c929b](https://github.com/DontMash/regningen/commit/86c929b))
- Reduce custom infrastructure and simplify PWA integration ([4de32f4](https://github.com/DontMash/regningen/commit/4de32f4))
- Centralize shared policy and persistence identities ([3024f2a](https://github.com/DontMash/regningen/commit/3024f2a))
- Deepen Business Profile editing and discard protection ([282398c](https://github.com/DontMash/regningen/commit/282398c))

### 📖 Documentation

- **releasing:** Simplify release workflow documentation ([7cb654f](https://github.com/DontMash/regningen/commit/7cb654f))
- Establish judgment-based coding standards ([659e176](https://github.com/DontMash/regningen/commit/659e176))
- Simplify README for project newcomers ([541ac3e](https://github.com/DontMash/regningen/commit/541ac3e))

### 🏡 Chore

- Add PR-writing skill ([ade4570](https://github.com/DontMash/regningen/commit/ade4570))
- Update shadcn and unslop skills ([0317ea9](https://github.com/DontMash/regningen/commit/0317ea9))

### ✅ Tests

- **e2e:** Split app shell specs and robots by feature ([39b89e4](https://github.com/DontMash/regningen/commit/39b89e4))
- **vitals:** Add native Playwright Lighthouse audits ([87d60ce](https://github.com/DontMash/regningen/commit/87d60ce))
- **a11y:** Verify visible guidance alongside field descriptions ([e56e107](https://github.com/DontMash/regningen/commit/e56e107))
- **pwa:** Integrate explicit update discoverability checks ([7cf00ac](https://github.com/DontMash/regningen/commit/7cf00ac))
- Model browser profile storage failures accurately ([5f10593](https://github.com/DontMash/regningen/commit/5f10593))
- **invoicing:** Split InvoicePage mega-test into four focused tests ([0f6e4f0](https://github.com/DontMash/regningen/commit/0f6e4f0))

### 🤖 CI

- Split Validate workflow into parallel jobs ([ab66e50](https://github.com/DontMash/regningen/commit/ab66e50))
- Drop the offline network-isolation wrapper from CI gates ([c627d72](https://github.com/DontMash/regningen/commit/c627d72))

### ❤️ Contributors

- Sören Maschmann <soeren@maschmann.online>

## v1.0.0

### 🚀 Enhancements

- **invoicing:** Add local-first invoicing workflow (ecf707c)
- **invoicing:** Refine invoice editing and PDF layout (8df6995)
- **ui:** Add browser favicons (8ad0467)
- **ui:** Add typeset-aligned typography roles (1e85efc)
- **ui:** Add shared footer and accessible back-to-top navigation (87a8e79)

### 🩹 Fixes

- **invoicing:** Align form fields and validation feedback (6c53836)
- **ui:** Skip field hints in tab order (0e88064)

### 💅 Refactors

- Refresh app configuration and theme handling (212d27c)

### 📖 Documentation

- **testing:** Define unit and integration test intent (59f1b94)

### 🏡 Chore

- Initialize application (955fcc6)
- Remove scratch dir (ee9f21d)
- Update skills (84ddc82)

### ✅ Tests

- Add Vitest coverage gate and workflow tests (e54c905)
- **e2e:** Migrate suite to feature-oriented robots (169f434)
- **integration:** Strengthen outcome assertions (d3856cd)
- Organize support modules by runner (d033243)
- **vitest:** Migrate module suites to robots and scenarios (c71850d)
- **vitest:** Enforce all coverage metrics and cover draft resets (f16bb79)

### ❤️ Contributors

- Sören Maschmann <soeren@maschmann.online>
