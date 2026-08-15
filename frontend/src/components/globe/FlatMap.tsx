import { useMemo } from 'react'
import { cn } from '../../lib/cn'
import { MODE_COLOR } from '../../lib/format'
import type { GlobeArc, GlobeMarker } from './types'

const WIDTH = 1000
const HEIGHT = 500

/**
 * The still fallback for the globe: the same hubs and the same lanes on an
 * equirectangular projection.
 *
 * This is not a placeholder. Someone browsing with reduced motion on, or on a
 * machine without WebGL, gets the whole dataset and the same click targets —
 * they just do not get a planet that spins.
 */
export function FlatMap({
  markers,
  arcs,
  highlight = [],
  selected = null,
  onSelect,
  className,
  reason,
}: {
  markers: GlobeMarker[]
  arcs: GlobeArc[]
  highlight?: GlobeArc[]
  selected?: string | null
  onSelect?: (code: string) => void
  className?: string
  reason: 'reduced-motion' | 'no-webgl'
}) {
  const background = useMemo(() => arcs.map(toPaths), [arcs])
  const foreground = useMemo(() => highlight.map(toPaths), [highlight])

  return (
    <div className={cn('relative', className)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="size-full"
        role="img"
        aria-label="Freight network map"
      >
        <defs>
          <radialGradient id="flatmap-glow" cx="50%" cy="45%" r="60%">
            <stop offset="0%" stopColor="#111729" />
            <stop offset="100%" stopColor="#05070f" />
          </radialGradient>
        </defs>
        <rect width={WIDTH} height={HEIGHT} fill="url(#flatmap-glow)" />

        {/* Graticule, for a sense of where things are without a basemap image. */}
        <g stroke="#1c2439" strokeWidth="1">
          {[-60, -30, 0, 30, 60].map((lat) => (
            <line key={lat} x1={0} x2={WIDTH} y1={projectY(lat)} y2={projectY(lat)} />
          ))}
          {[-120, -60, 0, 60, 120].map((lon) => (
            <line key={lon} y1={0} y2={HEIGHT} x1={projectX(lon)} x2={projectX(lon)} />
          ))}
        </g>

        <g fill="none" strokeLinecap="round">
          {background.flatMap((paths, index) =>
            paths.map((path, part) => (
              <path
                key={`${arcs[index].id}-${part}`}
                d={path}
                stroke={arcs[index].color ?? MODE_COLOR[arcs[index].mode]}
                strokeWidth={0.9}
                opacity={highlight.length > 0 ? 0.16 : 0.42}
              />
            )),
          )}
          {foreground.flatMap((paths, index) =>
            paths.map((path, part) => (
              <path
                key={`${highlight[index].id}-${part}`}
                d={path}
                stroke={highlight[index].color ?? MODE_COLOR[highlight[index].mode]}
                strokeWidth={2.6}
                opacity={0.95}
              />
            )),
          )}
        </g>

        <g>
          {markers.map((marker) => {
            const isSelected = marker.code === selected
            return (
              <g key={marker.code}>
                {(marker.alert || isSelected) && (
                  <circle
                    cx={projectX(marker.lon)}
                    cy={projectY(marker.lat)}
                    r={isSelected ? 11 : 8}
                    fill={marker.color}
                    opacity={0.22}
                  />
                )}
                <circle
                  cx={projectX(marker.lon)}
                  cy={projectY(marker.lat)}
                  r={isSelected ? 5 : marker.alert ? 4 : 2.8}
                  fill={marker.color}
                  className={onSelect ? 'cursor-pointer' : undefined}
                  onClick={onSelect ? () => onSelect(marker.code) : undefined}
                >
                  <title>{marker.code}</title>
                </circle>
              </g>
            )
          })}
        </g>
      </svg>

      <p className="pointer-events-none absolute right-3 bottom-3 rounded-full border border-fog/70 bg-hull/80 px-2.5 py-1 text-[10px] text-faint backdrop-blur">
        {reason === 'reduced-motion'
          ? 'Static map — reduced motion is on'
          : 'Static map — WebGL unavailable'}
      </p>
    </div>
  )
}

function projectX(lon: number) {
  return ((lon + 180) / 360) * WIDTH
}

function projectY(lat: number) {
  return ((90 - lat) / 180) * HEIGHT
}

/**
 * An arc as one or two SVG paths.
 *
 * Two, when the route crosses the antimeridian: a Shanghai to Los Angeles
 * sailing is a short hop across the Pacific, but on a flat projection the naive
 * line runs backwards across the entire map. Splitting it at the edge and
 * continuing from the other side is what a reader expects to see.
 */
function toPaths(arc: GlobeArc): string[] {
  const from = { x: projectX(arc.from.lon), y: projectY(arc.from.lat) }
  const to = { x: projectX(arc.to.lon), y: projectY(arc.to.lat) }
  const crossesDateline = Math.abs(arc.to.lon - arc.from.lon) > 180

  if (!crossesDateline) return [curve(from, to)]

  const goingEast = arc.from.lon < arc.to.lon
  const exitX = goingEast ? 0 : WIDTH
  const entryX = goingEast ? WIDTH : 0

  // Split the vertical travel proportionally to how far each half runs.
  const firstSpan = Math.abs(exitX - from.x)
  const total = firstSpan + Math.abs(to.x - entryX)
  const seamY = from.y + (to.y - from.y) * (total === 0 ? 0.5 : firstSpan / total)

  return [
    curve(from, { x: exitX, y: seamY }),
    curve({ x: entryX, y: seamY }, to),
  ]
}

/** A gentle arc rather than a straight line, so overlapping lanes stay legible. */
function curve(from: { x: number; y: number }, to: { x: number; y: number }) {
  const midX = (from.x + to.x) / 2
  const midY = (from.y + to.y) / 2
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const lift = Math.min(70, distance * 0.16)
  return `M ${from.x} ${from.y} Q ${midX} ${midY - lift} ${to.x} ${to.y}`
}
