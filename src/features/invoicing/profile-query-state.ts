import { useDeferredValue, useEffect, useSyncExternalStore } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { BusinessProfileDraft } from './validation-contract'
import type { ProfileOperations } from './profile-contract'
import { isProfileStorageFailure } from './profile-contract'
import {
  clearBusinessProfileStorageFailure,
  markBusinessProfileStorageFailure,
} from './business-profile-storage-status'
import { runPwaCriticalOperation } from '@/features/pwa/pwa-critical-operations'
import { getApplicationResetGeneration } from '@/lib/application-reset-generation'

export const BUSINESS_PROFILE_QUERY_KEY = ['business-profile'] as const
const subscribeToHydration = () => () => {}

export function createProfileQueryHooks(
  operations: ProfileOperations,
  subscribe: (listener: () => void) => () => void,
) {
  function useBusinessProfile() {
    const hydrated = useSyncExternalStore(
      subscribeToHydration,
      () => true,
      () => false,
    )
    const query = useQuery({
      networkMode: 'always',
      queryKey: BUSINESS_PROFILE_QUERY_KEY,
      queryFn: async () => {
        try {
          const profile = await operations.load()
          clearBusinessProfileStorageFailure()
          return profile
        } catch (error) {
          if (isProfileStorageFailure(error))
            markBusinessProfileStorageFailure(error)
          throw error
        }
      },
      enabled: hydrated,
      staleTime: Infinity,
      retry: false,
    })
    // The profile arrives after the page has rendered. Deferring it lets React
    // draw the forms that need it in short steps instead of one blocking task.
    const data = useDeferredValue(query.data)
    return {
      ...query,
      data,
      isPending:
        query.isPending || (data === undefined && query.data !== undefined),
      failureKind: query.isError
        ? isProfileStorageFailure(query.error)
          ? ('storage' as const)
          : ('unexpected' as const)
        : null,
      readiness: operations.readiness(data?.profile, query.isError),
      async entryDestination() {
        const result = await query.refetch()
        const readiness = operations.readiness(
          result.data?.profile,
          result.isError,
        )
        return readiness.ready
          ? ('/invoice' as const)
          : readiness.reason === 'unavailable'
            ? null
            : ('/settings/profile' as const)
      },
    }
  }
  /** A Business Profile Version referenced by an archived invoice; null when it no longer exists. */
  function useBusinessProfileVersion(id: string) {
    return useQuery({
      networkMode: 'always',
      queryKey: [...BUSINESS_PROFILE_QUERY_KEY, 'version', id],
      queryFn: () => operations.loadProfileVersion(id),
      staleTime: Infinity,
      retry: false,
    })
  }
  function useSaveBusinessProfile(generation: string) {
    const client = useQueryClient()
    return useMutation({
      networkMode: 'always',
      mutationFn: (profile: BusinessProfileDraft) =>
        runPwaCriticalOperation(() => operations.save(profile)),
      onSuccess: (result) => {
        if (!result.valid || generation !== getApplicationResetGeneration())
          return
        clearBusinessProfileStorageFailure()
        client.setQueryData(BUSINESS_PROFILE_QUERY_KEY, result.version)
      },
      onError: (error) => {
        if (
          generation === getApplicationResetGeneration() &&
          isProfileStorageFailure(error)
        )
          markBusinessProfileStorageFailure(error)
      },
    })
  }
  function useDeleteBusinessProfile(generation: string) {
    const client = useQueryClient()
    return useMutation({
      networkMode: 'always',
      mutationFn: () => runPwaCriticalOperation(() => operations.delete()),
      onSuccess: () => {
        if (generation !== getApplicationResetGeneration()) return
        clearBusinessProfileStorageFailure()
        client.setQueryData(BUSINESS_PROFILE_QUERY_KEY, null)
      },
      onError: (error) => {
        if (
          generation === getApplicationResetGeneration() &&
          isProfileStorageFailure(error)
        )
          markBusinessProfileStorageFailure(error)
      },
    })
  }
  function useProfileStorageSync(onExternalChange?: () => void) {
    const client = useQueryClient()
    useEffect(
      () =>
        subscribe(() => {
          onExternalChange?.()
          void client.invalidateQueries({
            queryKey: BUSINESS_PROFILE_QUERY_KEY,
          })
        }),
      [client, onExternalChange],
    )
  }
  return {
    useBusinessProfile,
    useBusinessProfileVersion,
    useSaveBusinessProfile,
    useDeleteBusinessProfile,
    useProfileStorageSync,
  }
}
