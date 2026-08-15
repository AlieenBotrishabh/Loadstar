import type { TransportMode } from '../../lib/types'

export interface GlobeMarker {
  code: string
  lat: number
  lon: number
  color: string
  /** Pulses on the globe. Reserved for hubs under a live disruption. */
  alert?: boolean
}

export interface GlobeArc {
  id: string
  from: { lat: number; lon: number }
  to: { lat: number; lon: number }
  mode: TransportMode
  color?: string
}
