import type { Metrics } from './vitals-metrics'

// Reviewed from 90 native audits on 2026-10-15, AMD Ryzen AI 9 HX 370/Linux.
// Nine samples per state/device: median + max(20%, noise floor).
// Rounded UP to integer ms / 0.0001 CLS. See docs/vitals.md for context.
// These are fixed regression limits, never rewritten by an ordinary audit run.
export const budgets = {
  // Reviewed from nine samples/device on 2027-01-01, after the Landing Page was
  // separated from the Application. The mobile LCP is a goal, not derived from
  // measurements (median 1807 ms): keep the page below it, never raise it.
  home: {
    mobile: { lcp: 2500, cls: 0.0216, tbt: 50 },
    desktop: { lcp: 547, cls: 0.0264, tbt: 50 },
  },
  invoice: {
    mobile: { lcp: 13526, cls: 0.0203, tbt: 83 },
    desktop: { lcp: 2360, cls: 0.02, tbt: 50 },
  },
  settings: {
    mobile: { lcp: 9106, cls: 0.0229, tbt: 83 },
    desktop: { lcp: 1708, cls: 0.0234, tbt: 50 },
  },
  // Reviewed from three complete runs (nine samples/device) on 2026-10-25.
  // Existing page budgets above/below are deliberately unchanged.
  licenses: {
    mobile: { lcp: 10011, cls: 0.0338, tbt: 77 },
    desktop: { lcp: 1876, cls: 0.0201, tbt: 50 },
  },
  profile: {
    mobile: { lcp: 9904, cls: 0.0204, tbt: 62 },
    desktop: { lcp: 1849, cls: 0.02, tbt: 50 },
  },
} satisfies Record<string, Record<'mobile' | 'desktop', Metrics>>
