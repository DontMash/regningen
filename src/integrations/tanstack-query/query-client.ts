import { QueryClient } from '@tanstack/react-query'

let browserQueryClient: QueryClient | undefined

/**
 * Every server request gets its own client. The browser shares one, so
 * compositions outside React can read the cache the pages fill.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return new QueryClient()
  browserQueryClient ??= new QueryClient()
  return browserQueryClient
}
