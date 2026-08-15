/**
 * The HTTP client.
 *
 * Every failure the backend can produce arrives as `{error, detail, retryable}`,
 * so this normalises everything — including a dead network, which produces no
 * body at all — into one `ApiError` the UI can branch on. `retryable` decides
 * whether a screen offers a retry button or explains what to fix.
 */

import type {
  BlastRadius,
  CarrierPerformance,
  ChokepointResponse,
  CoLoadCandidate,
  Disruption,
  FragileHub,
  HealthResponse,
  HubDetail,
  HubSummary,
  ModeSplit,
  NetworkLeg,
  NetworkStats,
  QueryCatalogueEntry,
  Region,
  RouteComparison,
  RouteRequest,
  RouteSearchResponse,
  ShipmentDetail,
  ShipmentPage,
  TradeFlow,
} from './types'

// Empty in development: Vite proxies /api to the backend so the browser stays
// on one origin. In production this is the deployed API's base URL.
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

export class ApiError extends Error {
  readonly code: string
  readonly retryable: boolean
  readonly status: number
  readonly context?: Record<string, unknown>

  constructor(
    message: string,
    options: { code: string; retryable: boolean; status: number; context?: Record<string, unknown> },
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = options.code
    this.retryable = options.retryable
    this.status = options.status
    this.context = options.context
  }

  /** True when the graph itself is the problem, rather than this request. */
  get isDatabaseProblem() {
    return this.code === 'database_unavailable' || this.code === 'database_not_configured'
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    })
  } catch {
    // fetch only rejects when the request never completed: offline, DNS
    // failure, or the API host not answering at all.
    throw new ApiError('Could not reach the Loadstar API. Check your connection and try again.', {
      code: 'network_error',
      retryable: true,
      status: 0,
    })
  }

  if (!response.ok) {
    let payload: Record<string, unknown> = {}
    try {
      payload = await response.json()
    } catch {
      /* An error response without a JSON body: fall through to the default. */
    }

    // FastAPI's own 422 has a different shape from our error envelope.
    if (response.status === 422) {
      throw new ApiError('That request was not valid. Check the values and try again.', {
        code: 'invalid_request',
        retryable: false,
        status: 422,
        context: payload,
      })
    }

    throw new ApiError(
      (payload.detail as string) ?? `Request failed with status ${response.status}.`,
      {
        code: (payload.error as string) ?? 'unknown_error',
        retryable: (payload.retryable as boolean) ?? response.status >= 500,
        status: response.status,
        context: payload.context as Record<string, unknown> | undefined,
      },
    )
  }

  // A 200 is not a promise of JSON. A misconfigured deployment answers /api/*
  // with the SPA's own index.html, and parsing that would surface as
  // "Unexpected token '<'" — a message that tells the reader nothing about the
  // actual problem, which is configuration.
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError(
      'The API returned a response that was not JSON. In a deployed build this usually means ' +
        'VITE_API_URL is unset or points at the frontend itself rather than at the API.',
      { code: 'invalid_response', retryable: false, status: response.status },
    )
  }
}

function query(params: Record<string, string | number | boolean | null | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const serialised = search.toString()
  return serialised ? `?${serialised}` : ''
}

export const api = {
  health: () => request<HealthResponse>('/api/health'),

  stats: () => request<NetworkStats>('/api/network/stats'),
  hubs: (params: { region?: string; type?: string; search?: string } = {}) =>
    request<HubSummary[]>(`/api/network/hubs${query(params)}`),
  hub: (code: string) => request<HubDetail>(`/api/network/hubs/${encodeURIComponent(code)}`),
  legs: (params: { mode?: string; corridor?: string; limit?: number } = {}) =>
    request<NetworkLeg[]>(`/api/network/legs${query(params)}`),
  regions: () => request<Region[]>('/api/network/regions'),

  searchRoutes: (body: RouteRequest) =>
    request<RouteSearchResponse>('/api/routes/search', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  compareRoutes: (body: RouteRequest, disruptionIds: string[]) =>
    request<RouteComparison>('/api/routes/compare', {
      method: 'POST',
      body: JSON.stringify({ ...body, disruption_ids: disruptionIds }),
    }),
  chokepoints: (origin: string, destination: string, maxHops = 4) =>
    request<ChokepointResponse>(
      `/api/routes/chokepoints${query({ origin, destination, max_hops: maxHops })}`,
    ),

  disruptions: (status?: string) => request<Disruption[]>(`/api/disruptions${query({ status })}`),
  blastRadius: (id: string) =>
    request<BlastRadius>(`/api/disruptions/${encodeURIComponent(id)}/blast-radius`),

  shipments: (
    params: {
      status?: string
      priority?: string
      origin?: string
      destination?: string
      at_risk?: boolean
      search?: string
      skip?: number
      limit?: number
    } = {},
  ) => request<ShipmentPage>(`/api/shipments${query(params)}`),
  shipment: (ref: string) => request<ShipmentDetail>(`/api/shipments/${encodeURIComponent(ref)}`),

  fragileHubs: (limit = 12) => request<FragileHub[]>(`/api/insights/fragile-hubs${query({ limit })}`),
  coload: (limit = 16) => request<CoLoadCandidate[]>(`/api/insights/coload${query({ limit })}`),
  carriers: () => request<CarrierPerformance[]>('/api/insights/carriers'),
  tradeFlows: (limit = 14) => request<TradeFlow[]>(`/api/insights/trade-flows${query({ limit })}`),
  modeSplit: () => request<ModeSplit[]>('/api/insights/mode-split'),

  queryCatalogue: () => request<QueryCatalogueEntry[]>('/api/meta/queries'),
}
