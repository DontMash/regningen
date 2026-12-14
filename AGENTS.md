## Verification

After any code-related changes, run these package scripts and require each to pass before considering the work complete:

- `pnpm format:fix`
- `pnpm lint:fix`
- `pnpm typecheck`
- `pnpm build`
- `pnpm test:coverage`
- `pnpm test:e2e`

## Coding standards

When designing, implementing, or reviewing changes, read [CODING_STANDARDS.md](CODING_STANDARDS.md) for judgment-based standards and links to detailed policies.

## Testing

Test architecture, contribution workflow, setup policy, and support-module locations: [docs/testing.md](docs/testing.md).

## Releasing

Release workflow, version overrides, and bundled release data: [docs/releasing.md](docs/releasing.md).

## Agent skills

### Issue tracker

Issues and specs live as markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Triage uses the five default state labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
