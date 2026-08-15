/** Display formatting. Kept in one place so a TEU reads the same on every screen. */

import type { HubType, ShipmentPriority, ShipmentStatus, TransportMode } from './types'

const compactUsd = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const plainNumber = new Intl.NumberFormat('en-US')

/** Money as a planner reads it: $1,840 exact when small, $2.4M when not. */
export function usd(value: number, { compact = false }: { compact?: boolean } = {}) {
  if (compact || Math.abs(value) >= 1_000_000) return `$${compactUsd.format(value)}`
  return `$${plainNumber.format(Math.round(value))}`
}

export function signedUsd(value: number) {
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${usd(Math.abs(value))}`
}

export function number(value: number, fractionDigits = 0) {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
}

export function compact(value: number) {
  return compactUsd.format(value)
}

/** Transit time in the unit that fits: hours below a day, days above. */
export function duration(hours: number) {
  if (hours < 24) return `${hours.toFixed(0)}h`
  const days = hours / 24
  return `${days.toFixed(days < 10 ? 1 : 0)}d`
}

export function signedDays(days: number) {
  const sign = days > 0 ? '+' : ''
  return `${sign}${days.toFixed(1)}d`
}

export function percent(fraction: number, digits = 0) {
  return `${(fraction * 100).toFixed(digits)}%`
}

/** Emissions, in the unit that stays readable across four orders of magnitude. */
export function co2(kg: number) {
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)}t`
  return `${Math.round(kg)}kg`
}

export function km(value: number) {
  if (value >= 10_000) return `${compactUsd.format(value)} km`
  return `${plainNumber.format(Math.round(value))} km`
}

export function date(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function dateRange(from: string, to: string) {
  return `${date(from)} – ${date(to)}`
}

export const MODE_LABEL: Record<TransportMode, string> = {
  SEA: 'Sea',
  AIR: 'Air',
  RAIL: 'Rail',
  INLAND: 'Inland',
}

/** Fixed hue per mode. A colour must mean the same thing everywhere. */
export const MODE_COLOR: Record<TransportMode, string> = {
  SEA: '#38bdf8',
  AIR: '#fbbf24',
  RAIL: '#a78bfa',
  INLAND: '#34d399',
}

export const MODE_CLASS: Record<TransportMode, string> = {
  SEA: 'text-sea border-sea/30 bg-sea/10',
  AIR: 'text-air border-air/30 bg-air/10',
  RAIL: 'text-railmode border-railmode/30 bg-railmode/10',
  INLAND: 'text-inland border-inland/30 bg-inland/10',
}

export const HUB_TYPE_LABEL: Record<HubType, string> = {
  SEAPORT: 'Seaport',
  AIRPORT: 'Air cargo',
  RAIL: 'Rail terminal',
  INLAND: 'Inland terminal',
  CANAL: 'Canal transit',
}

export const STATUS_CLASS: Record<ShipmentStatus, string> = {
  PLANNED: 'text-signal border-signal/30 bg-signal/10',
  IN_TRANSIT: 'text-beacon border-beacon/30 bg-beacon/10',
  AT_RISK: 'text-alert border-alert/30 bg-alert/10',
  DELIVERED: 'text-muted border-fog bg-fog/20',
}

export const STATUS_LABEL: Record<ShipmentStatus, string> = {
  PLANNED: 'Planned',
  IN_TRANSIT: 'In transit',
  AT_RISK: 'At risk',
  DELIVERED: 'Delivered',
}

export const PRIORITY_CLASS: Record<ShipmentPriority, string> = {
  STANDARD: 'text-muted border-fog bg-fog/20',
  EXPRESS: 'text-warn border-warn/30 bg-warn/10',
  CRITICAL: 'text-alert border-alert/30 bg-alert/10',
}

/** Severity 1-5 to a colour, used by the disruption cards and the globe. */
export function severityClass(severity: number) {
  if (severity >= 5) return 'text-alert border-alert/40 bg-alert/15'
  if (severity >= 4) return 'text-alert border-alert/30 bg-alert/10'
  if (severity >= 3) return 'text-warn border-warn/30 bg-warn/10'
  return 'text-muted border-fog bg-fog/20'
}

export function severityColor(severity: number) {
  if (severity >= 4) return '#ff5c72'
  if (severity >= 3) return '#ffb545'
  return '#97a2c4'
}

/** "SGSIN → NLRTM → USNYC" for a route summary line. */
export function routeLabel(codes: string[]) {
  return codes.join(' → ')
}
