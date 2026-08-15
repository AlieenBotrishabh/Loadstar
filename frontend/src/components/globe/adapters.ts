/** Turns API payloads into the primitives the globe draws. */

import { MODE_COLOR, severityColor } from '../../lib/format'
import type { HubSummary, NetworkLeg, RouteOption } from '../../lib/types'
import type { GlobeArc, GlobeMarker } from './types'

const HUB_COLOR = '#5fd8ff'
const HUB_QUIET = '#4a5c8a'

export function hubsToMarkers(
  hubs: HubSummary[],
  { alertCodes = new Set<string>() }: { alertCodes?: Set<string> } = {},
): GlobeMarker[] {
  return hubs.map((hub) => {
    const disrupted = alertCodes.has(hub.code) || hub.disruptions.some((d) => d.severity >= 3)
    const severity = Math.max(0, ...hub.disruptions.map((d) => d.severity))
    return {
      code: hub.code,
      lat: hub.lat,
      lon: hub.lon,
      // Size of the port is carried by brightness, not by radius — a big dot on
      // the globe reads as "important now", which is what disruption means here.
      color: disrupted ? severityColor(severity) : hub.capacity_teu_week > 90_000 ? HUB_COLOR : HUB_QUIET,
      alert: disrupted,
    }
  })
}

export function legsToArcs(legs: NetworkLeg[]): GlobeArc[] {
  return legs.map((leg) => ({
    id: `${leg.from_code}-${leg.to_code}-${leg.mode}-${leg.carrier}`,
    from: { lat: leg.from_lat, lon: leg.from_lon },
    to: { lat: leg.to_lat, lon: leg.to_lon },
    mode: leg.mode,
  }))
}

/** A chosen route, drawn as a highlighted chain of arcs. */
export function routeToArcs(route: RouteOption, color?: string): GlobeArc[] {
  const arcs: GlobeArc[] = []
  for (let index = 0; index < route.hubs.length - 1; index += 1) {
    const from = route.hubs[index]
    const to = route.hubs[index + 1]
    const leg = route.legs[index]
    arcs.push({
      id: `route-${from.code}-${to.code}-${index}`,
      from: { lat: from.lat, lon: from.lon },
      to: { lat: to.lat, lon: to.lon },
      mode: leg?.mode ?? 'SEA',
      color: color ?? (leg ? MODE_COLOR[leg.mode] : undefined),
    })
  }
  return arcs
}

/** Markers for a set of hub-shaped records that are not full HubSummary rows. */
export function pointsToMarkers(
  points: { code: string; lat: number; lon: number }[],
  color: string,
  alert = false,
): GlobeMarker[] {
  return points.map((point) => ({ ...point, color, alert }))
}
