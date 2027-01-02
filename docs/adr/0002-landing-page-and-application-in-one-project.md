# The Landing Page and the Application share one project and one address

The Landing Page must load fast and rank well, while the Application brings a database, a service worker and release notes. We keep both in one TanStack Start project on one origin, and separate them by route: only the Application's layout loads that code. The Landing Page stays a React page, is the same for every visitor, and is prerendered.

The origin is the hard constraint. Business Profiles and Invoices live in the browser's storage for that origin (see [ADR 0001](0001-sqlite-in-the-browser.md)). Serving the Application from another domain or subdomain would leave existing users without their data.

## Considered Options

- **A monorepo with a separate Landing Page project**: rejected. The slowness came from the root route loading the Application's code on every page, not from sharing a project. A split would add a second build, shared packages for translations, styles and visibility rules, and a more complex release, for one page in two languages. Reconsider it if the public side grows into a blog or many guides, or needs its own releases. Both projects must then still be served from the same origin.
- **A Landing Page without React**: fastest in a prototype (2.4 s until the main content on Lighthouse's simulated phone, against 3.1 s with React and 11.8 s before). Rejected because React without the Application's code is close enough, and keeps one way to build pages.

## Consequences

- The root route is loaded by the Landing Page too. Anything that only the Application needs belongs in the Application's layout.
- A route's `pendingComponent` is not split into its own chunk. Importing it from a full page module puts that page into the startup code of every page, including the Landing Page.
