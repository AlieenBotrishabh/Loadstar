/**
 * React Query hooks.
 *
 * Retry policy is the interesting part: a 404 or a validation error should fail
 * immediately, because retrying an unknown hub code will never start working.
 * Only errors the backend marked `retryable` — a database blip, a cold-started
 * server — are worth a second attempt.
 */

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { ApiError, api } from './api'
import type { RouteRequest } from './types'

export function shouldRetry(failureCount: number, error: unknown) {
  if (error instanceof ApiError && !error.retryable) return false
  return failureCount < 2
}

const MINUTE = 60_000

/* --- network ------------------------------------------------------------ */

export const useHealth = (options: { interval?: number } = {}) =>
  useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: options.interval,
    retry: 1,
    staleTime: 15_000,
  })

export const useStats = () =>
  useQuery({ queryKey: ['stats'], queryFn: api.stats, retry: shouldRetry, staleTime: 5 * MINUTE })

export const useHubs = (params: { region?: string; type?: string; search?: string } = {}) =>
  useQuery({
    queryKey: ['hubs', params],
    queryFn: () => api.hubs(params),
    retry: shouldRetry,
    staleTime: 5 * MINUTE,
    placeholderData: keepPreviousData,
  })

export const useHub = (code: string | null) =>
  useQuery({
    queryKey: ['hub', code],
    queryFn: () => api.hub(code as string),
    enabled: Boolean(code),
    retry: shouldRetry,
    staleTime: 5 * MINUTE,
  })

export const useLegs = (params: { mode?: string; limit?: number } = {}) =>
  useQuery({
    queryKey: ['legs', params],
    queryFn: () => api.legs(params),
    retry: shouldRetry,
    staleTime: 10 * MINUTE,
  })

export const useRegions = () =>
  useQuery({ queryKey: ['regions'], queryFn: api.regions, retry: shouldRetry, staleTime: 30 * MINUTE })

/* --- routing ------------------------------------------------------------ */

/**
 * Route search is a mutation, not a query: it is an explicit action the planner
 * takes, results should persist while they change the form, and it must not
 * re-run on window focus.
 */
export const useRouteSearch = () =>
  useMutation({
    mutationFn: (request: RouteRequest) => api.searchRoutes(request),
    retry: shouldRetry,
  })

export const useRouteComparison = () =>
  useMutation({
    mutationFn: ({ request, disruptionIds }: { request: RouteRequest; disruptionIds: string[] }) =>
      api.compareRoutes(request, disruptionIds),
    retry: shouldRetry,
  })

export const useChokepoints = (origin: string | null, destination: string | null) =>
  useQuery({
    queryKey: ['chokepoints', origin, destination],
    queryFn: () => api.chokepoints(origin as string, destination as string),
    enabled: Boolean(origin && destination && origin !== destination),
    retry: shouldRetry,
    staleTime: 5 * MINUTE,
  })

/* --- disruptions -------------------------------------------------------- */

export const useDisruptions = (status?: string) =>
  useQuery({
    queryKey: ['disruptions', status ?? 'all'],
    queryFn: () => api.disruptions(status),
    retry: shouldRetry,
    staleTime: 2 * MINUTE,
  })

export const useBlastRadius = (id: string | null) =>
  useQuery({
    queryKey: ['blast-radius', id],
    queryFn: () => api.blastRadius(id as string),
    enabled: Boolean(id),
    retry: shouldRetry,
    staleTime: 2 * MINUTE,
  })

/* --- shipments ---------------------------------------------------------- */

export const useShipments = (params: Parameters<typeof api.shipments>[0] = {}) =>
  useQuery({
    queryKey: ['shipments', params],
    queryFn: () => api.shipments(params),
    retry: shouldRetry,
    staleTime: MINUTE,
    placeholderData: keepPreviousData,
  })

export const useShipment = (ref: string | undefined) =>
  useQuery({
    queryKey: ['shipment', ref],
    queryFn: () => api.shipment(ref as string),
    enabled: Boolean(ref),
    retry: shouldRetry,
    staleTime: MINUTE,
  })

/* --- insights ----------------------------------------------------------- */

export const useFragileHubs = (limit = 12) =>
  useQuery({
    queryKey: ['fragile-hubs', limit],
    queryFn: () => api.fragileHubs(limit),
    retry: shouldRetry,
    staleTime: 5 * MINUTE,
  })

export const useCoload = (limit = 16) =>
  useQuery({
    queryKey: ['coload', limit],
    queryFn: () => api.coload(limit),
    retry: shouldRetry,
    staleTime: 5 * MINUTE,
  })

export const useCarriers = () =>
  useQuery({ queryKey: ['carriers'], queryFn: api.carriers, retry: shouldRetry, staleTime: 10 * MINUTE })

export const useTradeFlows = (limit = 14) =>
  useQuery({
    queryKey: ['trade-flows', limit],
    queryFn: () => api.tradeFlows(limit),
    retry: shouldRetry,
    staleTime: 10 * MINUTE,
  })

export const useModeSplit = () =>
  useQuery({
    queryKey: ['mode-split'],
    queryFn: api.modeSplit,
    retry: shouldRetry,
    staleTime: 10 * MINUTE,
  })

export const useQueryCatalogue = () =>
  useQuery({
    queryKey: ['query-catalogue'],
    queryFn: api.queryCatalogue,
    retry: shouldRetry,
    staleTime: Infinity,
  })
