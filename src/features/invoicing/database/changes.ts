import type { DatabaseTopic } from './protocol'

export const CHANGE_CHANNEL = 'regningen-database'

/** Announced on the BroadcastChannel after a commit. */
export type DatabaseChange = { source: string; topics: DatabaseTopic[] }
