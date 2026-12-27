# Business Profiles and Invoices live in a SQLite database in the browser

Business Profiles and the Invoice archive were two JSON documents in `localStorage`, rewritten whole on every change. Tabs could overwrite each other, an import could end half done, and the stored shape had no upgrade path. We store them in SQLite compiled to WebAssembly, on the browser's private file system (OPFS), accessed through Drizzle. That gives us transactions, constraints, SQL migrations and a base for searching Invoices later. The data still never leaves the browser.

## Considered Options

- **PGlite (Postgres compiled to WebAssembly)**: built as a prototype and rejected. It missed the performance budgets of the Invoice page, took 0.8 s to show a saved profile on a returning visit (SQLite: 0.25 s), and grew the offline cache from 4.5 MB to 21.2 MB (SQLite: 5.7 MB).
- **IndexedDB**: needs no download and met the same budgets. Rejected because it has no SQL, no foreign keys or checks, and no Drizzle.
- **SQLite's own multi-tab storage (`opfs`)**: needs COOP and COEP headers on every page, which restrict loading scripts from other origins, such as the optional analytics script. We use `opfs-sahpool`, which needs no headers but allows one connection at a time.

## Consequences

- Tabs take turns. Each has its own SQLite engine and holds the database files for one transaction at a time, guarded by a Web Lock. A slow transaction therefore blocks every tab, so hashing and PDF rendering happen outside transactions.
- The page never reaches the database directly. It asks the database worker to run whole domain operations, each in one transaction, so a frozen page cannot keep other tabs waiting. Drizzle also runs only there. Loading it into the page roughly doubled the time the Invoice page was blocked, which put it over budget in most runs.
- Drizzle has no driver for SQLite's WebAssembly build, so we use its generic `sqlite-proxy` driver and our own `transaction`.
- The worker script's response needs `'wasm-unsafe-eval'` in its Content Security Policy. Documents do not.
