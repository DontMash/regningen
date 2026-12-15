import { getQueryClient } from './query-client'

export function getContext() {
  return {
    queryClient: getQueryClient(),
  }
}
export default function TanstackQueryProvider() {}
