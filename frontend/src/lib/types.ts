/**
 * The API contract, mirrored from the pydantic schemas in `backend/app/models`.
 *
 * Hand-written rather than generated: the surface is small enough that a
 * generator would be more machinery than it saves, and writing them out keeps
 * the field names honest — a rename on the backend shows up here as a type
 * error rather than as `undefined` on screen.
 */

export type TransportMode = 'SEA' | 'AIR' | 'RAIL' | 'INLAND'
export type HubType = 'SEAPORT' | 'AIRPORT' | 'RAIL' | 'INLAND' | 'CANAL'
export type RoutePriority = 'balanced' | 'cost' | 'time' | 'co2' | 'reliability'
export type ShipmentStatus = 'PLANNED' | 'IN_TRANSIT' | 'AT_RISK' | 'DELIVERED'
export type ShipmentPriority = 'STANDARD' | 'EXPRESS' | 'CRITICAL'
export type DisruptionStatus = 'ACTIVE' | 'FORECAST' | 'RESOLVED'

export interface DisruptionBadge {
  id: string
  name: string
  type: string
  severity: number
  impact_pct: number | null
}

export interface HubSummary {
  code: string
  name: string
  city: string
  country: string
  region: string
  type: HubType
  lat: number
  lon: number
  reefer: boolean
  hazmat_cleared: boolean
  capacity_teu_week: number
  outbound_legs: number
  inbound_legs: number
  disruptions: DisruptionBadge[]
}

export interface HubService {
  direction: 'inbound' | 'outbound'
  mode: TransportMode
  carrier: string
  service: string
  corridor: string
  hub_code: string
  hub_name: string
  hub_country: string
  lat: number
  lon: number
  distance_km: number
  transit_hours: number
  cost_usd_per_teu: number
  co2_kg_per_teu: number
  capacity_teu: number
  departures_per_week: number
  reliability: number
  via: string[]
}

export interface HubDisruption extends DisruptionBadge {
  status: DisruptionStatus
  active: boolean
  headline: string
  starts_on: string
  ends_on: string
}

export interface HubDetail extends Omit<HubSummary, 'outbound_legs' | 'inbound_legs' | 'disruptions'> {
  outbound: HubService[]
  inbound: HubService[]
  carriers: { code: string; name: string; mode: TransportMode; reliability: number }[]
  disruptions: HubDisruption[]
  live_shipments: number
  live_teu: number
  live_cargo_value_usd: number
}

export interface NetworkLeg {
  from_code: string
  from_lat: number
  from_lon: number
  to_code: string
  to_lat: number
  to_lon: number
  mode: TransportMode
  carrier: string
  service: string
  corridor: string
  service_kind: string
  via: string[]
  distance_km: number
  transit_hours: number
  cost_usd_per_teu: number
  co2_kg_per_teu: number
  capacity_teu: number
  reliability: number
}

export interface NetworkStats {
  hubs: number
  legs: number
  network_km: number
  carriers: number
  shipments: number
  teu: number
  cargo_value_usd: number
  live_shipments: number
  at_risk: number
  disruptions: number
  active_disruptions: number
}

export interface Region {
  code: string
  name: string
  hubs: number
}

/* --- routing ----------------------------------------------------------- */

export interface RouteRequest {
  origin: string
  destination: string
  teu?: number
  max_hops?: number
  modes?: TransportMode[]
  needs_reefer?: boolean
  needs_hazmat?: boolean
  avoid_hubs?: string[]
  avoid_disrupted?: boolean
  priority?: RoutePriority
  limit?: number
}

export interface RouteLeg {
  sequence: number
  from: string
  to: string
  mode: TransportMode
  carrier: string
  service: string
  corridor: string
  via: string[]
  distance_km: number
  transit_hours: number
  cost_usd_per_teu: number
  co2_kg_per_teu: number
  capacity_teu: number
  departures_per_week: number
  reliability: number
}

/**
 * A waypoint on a route — deliberately narrower than `HubSummary`.
 *
 * A search returns up to eight options of up to five hubs each; repeating every
 * port's capacity, equipment and disruption list forty times would bloat the
 * payload for fields the itinerary never renders.
 */
export interface RouteHub {
  code: string
  name: string
  city: string
  country: string
  region: string
  type: HubType
  lat: number
  lon: number
}

export interface RouteOption {
  hubs: RouteHub[]
  legs: RouteLeg[]
  hops: number
  cost_usd_per_teu: number
  transit_hours: number
  transit_days: number
  co2_kg_per_teu: number
  distance_km: number
  reliability: number
  score: number
  total_cost_usd: number
}

export interface RouteSearchResponse {
  origin: string
  destination: string
  teu: number
  priority: string
  max_hops: number
  blocked_hubs: string[]
  options: RouteOption[]
  suggestion: string | null
}

export interface RouteDelta {
  cost_usd_per_teu: number
  transit_hours: number
  transit_days: number
  co2_kg_per_teu: number
  hops: number
  reliability: number
  total_cost_usd: number
}

export interface RouteComparison {
  origin: string
  destination: string
  teu: number
  blocked_hubs: string[]
  disruption_ids: string[]
  baseline: RouteOption | null
  alternative: RouteOption | null
  delta: RouteDelta | null
  still_routable: boolean
  headline: string
}

export interface Chokepoint {
  code: string
  name: string
  city: string
  country: string
  type: HubType
  region: string
  lat: number
  lon: number
  total_routes: number
  routes_using: number
}

export interface ChokepointResponse {
  origin: string
  destination: string
  max_hops: number
  total_routes: number
  fewest_hops: number | null
  chokepoints: Chokepoint[]
}

/* --- disruptions -------------------------------------------------------- */

export interface AffectedHub {
  code: string
  name: string
  city: string
  country: string
  region: string
  type: HubType
  lat: number
  lon: number
  impact_pct: number
}

export interface Disruption {
  id: string
  name: string
  type: string
  severity: number
  status: DisruptionStatus
  active: boolean
  headline: string
  note: string
  starts_on: string
  ends_on: string
  affected_hubs: AffectedHub[]
}

export interface ExposedShipment {
  ref: string
  teu: number
  priority: ShipmentPriority
  status: ShipmentStatus
  cargo_value_usd: number
  deadline_days: number
  planned_transit_hours: number
  booked_on: string
  blocked_at: string[]
  customer_id: string
  customer_name: string
  customer_segment: string
  commodity_sku: string
  commodity_name: string
  commodity_category: string
  commodity_reefer: boolean
  shelf_life_days: number | null
  origin_code: string
  origin_name: string
  destination_code: string
  destination_name: string
}

export interface BlastRadius extends Disruption {
  affected_hub_codes: string[]
  exposed_shipments: number
  exposed_teu: number
  exposed_cargo_value_usd: number
  exposed_critical: number
  shipments: ExposedShipment[]
  by_region: { code: string; name: string; shipments: number; teu: number; cargo_value_usd: number }[]
  by_commodity: {
    sku: string
    name: string
    category: string
    reefer: boolean
    shelf_life_days: number | null
    shipments: number
    teu: number
    cargo_value_usd: number
  }[]
  by_customer: {
    id: string
    name: string
    segment: string
    region: string
    shipments: number
    teu: number
    cargo_value_usd: number
  }[]
}

/* --- shipments ---------------------------------------------------------- */

export interface ShipmentSummary {
  ref: string
  teu: number
  priority: ShipmentPriority
  status: ShipmentStatus
  at_risk: boolean
  booked_on: string
  deadline_days: number
  hops: number
  planned_transit_hours: number
  planned_cost_usd_per_teu: number
  planned_co2_kg_per_teu: number
  cargo_value_usd: number
  customer_id: string
  customer_name: string
  commodity_sku: string
  commodity_name: string
  commodity_category: string
  origin_code: string
  origin_name: string
  origin_country: string
  destination_code: string
  destination_name: string
  destination_country: string
}

export interface ShipmentPage {
  total: number
  skip: number
  limit: number
  items: ShipmentSummary[]
}

export interface ItineraryStop {
  sequence: number
  code: string
  name: string
  city: string
  country: string
  region: string
  type: HubType
  lat: number
  lon: number
}

export interface ShipmentDetail extends Omit<ShipmentSummary, 'origin_country' | 'destination_country'> {
  customer_segment: string
  customer_region: string
  commodity_reefer: boolean
  commodity_hazmat: boolean
  shelf_life_days: number | null
  itinerary: ItineraryStop[]
  transits: { code: string; name: string; type: HubType; lat: number; lon: number }[]
  disruptions: {
    id: string
    name: string
    type: string
    severity: number
    headline: string
    hub_code: string
    hub_name: string
    impact_pct: number
  }[]
}

/* --- insights ----------------------------------------------------------- */

export interface FragileHub {
  code: string
  name: string
  city: string
  country: string
  region: string
  type: HubType
  lat: number
  lon: number
  live_shipments: number
  live_teu: number
  cargo_value_usd: number
  onward_legs: number
  onward_hubs: number
  active_disruptions: number
  fragility_score: number
}

export interface CoLoadCandidate {
  first_ref: string
  first_teu: number
  first_priority: ShipmentPriority
  first_origin: string
  first_value: number
  second_ref: string
  second_teu: number
  second_priority: ShipmentPriority
  second_origin: string
  second_value: number
  destination_code: string
  destination_name: string
  combined_teu: number
  shared_hubs: number
  shared_hub_codes: string[]
}

export interface CarrierPerformance {
  code: string
  name: string
  mode: TransportMode
  hq_country: string
  stated_reliability: number
  founded: number
  hubs_served: number
  legs: number
  avg_leg_reliability: number
  avg_cost_usd_per_teu: number
  network_km: number
  corridors: string[]
}

export interface TradeFlow {
  from_code: string
  from_name: string
  to_code: string
  to_name: string
  shipments: number
  teu: number
  cargo_value_usd: number
}

export interface ModeSplit {
  mode: TransportMode
  legs: number
  avg_cost_usd_per_teu: number
  avg_transit_hours: number
  avg_co2_kg_per_teu: number
  avg_reliability: number
  avg_distance_km: number
}

/* --- meta --------------------------------------------------------------- */

export interface QueryCatalogueEntry {
  key: string
  title: string
  group: string
  summary: string
  why_graph: string | null
  hops: string
  cypher: string
}

export interface HealthResponse {
  status: string
  version: string
  database: {
    status: 'connected' | 'unreachable' | 'not_configured'
    detail: string | null
    latency_ms?: number
    uri_host: string | null
    database: string
    environment: string
  }
}
