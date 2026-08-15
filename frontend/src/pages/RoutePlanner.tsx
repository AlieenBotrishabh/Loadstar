import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Globe } from '../components/globe/Globe'
import { hubsToMarkers, legsToArcs, routeToArcs } from '../components/globe/adapters'
import { Badge, Button, Card, SectionHeading, Stat } from '../components/ui/primitives'
import { CheckboxGroup, Field, HubPicker, NumberInput, SegmentedControl, Toggle } from '../components/ui/controls'
import { EmptyState, ErrorState, SkeletonCards, Spinner } from '../components/ui/states'
import { useChokepoints, useHubs, useLegs, useRouteSearch } from '../lib/queries'
import { MODE_CLASS, MODE_COLOR, MODE_LABEL, co2, duration, km, percent, usd } from '../lib/format'
import type { RoutePriority, RouteOption, TransportMode } from '../lib/types'

const ALL_MODES: TransportMode[] = ['SEA', 'AIR', 'RAIL', 'INLAND']

/** Lanes chosen because each one shows something different. */
const EXAMPLE_LANES = [
  {
    label: 'Nhava Sheva → Rotterdam',
    origin: 'INNSA',
    destination: 'NLRTM',
    why: 'The Suez lane: a direct mainline against a Cape-routed alternative',
  },
  {
    label: 'Haiphong → Gdansk',
    origin: 'VNHPH',
    destination: 'PLGDN',
    why: 'Only five routes exist, and every one passes through the same three hubs',
  },
  {
    label: 'Shanghai → Duisburg',
    origin: 'CNSHA',
    destination: 'RLDUI',
    why: 'Sea, rail and air all compete on this one',
  },
  {
    label: 'Santos → Busan',
    origin: 'BRSSZ',
    destination: 'KRPUS',
    why: 'A long haul with no direct service at all',
  },
]

const PRIORITIES: { value: RoutePriority; label: string; hint: string }[] = [
  { value: 'balanced', label: 'Balanced', hint: 'A sensible compromise across all four' },
  { value: 'cost', label: 'Cheapest', hint: 'Lowest cost per TEU' },
  { value: 'time', label: 'Fastest', hint: 'Shortest door-to-door transit' },
  { value: 'co2', label: 'Greenest', hint: 'Lowest emissions per TEU' },
  { value: 'reliability', label: 'Safest', hint: 'Highest compounded on-time probability' },
]

export default function RoutePlanner() {
  const [params] = useSearchParams()
  const hubsQuery = useHubs()
  const legsQuery = useLegs({ limit: 380 })
  const search = useRouteSearch()

  const [origin, setOrigin] = useState(params.get('origin') ?? 'INNSA')
  const [destination, setDestination] = useState(params.get('destination') ?? 'NLRTM')
  const [teu, setTeu] = useState(12)
  const [maxHops, setMaxHops] = useState(3)
  const [modes, setModes] = useState<TransportMode[]>(ALL_MODES)
  const [priority, setPriority] = useState<RoutePriority>('balanced')
  const [needsReefer, setNeedsReefer] = useState(false)
  const [needsHazmat, setNeedsHazmat] = useState(false)
  const [avoidDisrupted, setAvoidDisrupted] = useState(true)
  const [hovered, setHovered] = useState<number | null>(null)

  const chokepoints = useChokepoints(origin, destination)

  const runSearch = () => {
    if (!origin || !destination || origin === destination || modes.length === 0) return
    search.mutate({
      origin,
      destination,
      teu,
      max_hops: maxHops,
      modes,
      priority,
      needs_reefer: needsReefer,
      needs_hazmat: needsHazmat,
      avoid_disrupted: avoidDisrupted,
      limit: 8,
    })
  }

  // Run once when the hub list first arrives so the page is never empty on
  // arrival — a planner landing here should see a real answer, not a blank form.
  useEffect(() => {
    if (hubsQuery.data && !search.data && !search.isPending) runSearch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hubsQuery.data])

  const hubs = hubsQuery.data ?? []
  const markers = useMemo(() => hubsToMarkers(hubs), [hubs])
  const backgroundArcs = useMemo(() => legsToArcs(legsQuery.data ?? []), [legsQuery.data])

  const options = search.data?.options ?? []
  const shown = hovered !== null ? options[hovered] : options[0]
  const highlight = useMemo(() => (shown ? routeToArcs(shown) : []), [shown])

  const invalid = origin === destination

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Route planner"
        title="Move a container"
        description="Every path up to four legs deep, costed end to end and ranked by what matters for this booking. Capacity, reefer plugs and hazmat clearance are enforced along the whole route, not leg by leg."
      />

      <div className="mt-8 grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* ---------------------------------------------------------- form */}
        <form
          className="surface-quiet h-fit space-y-4 p-4"
          onSubmit={(event) => {
            event.preventDefault()
            runSearch()
          }}
        >
          {/* Somewhere to start. A planner knows which lane they care about; a
              reviewer opening this cold does not, and the lanes worth seeing
              first are not guessable from a list of 85 ports. */}
          <div>
            <span className="label-caps mb-1.5 block">Try a lane</span>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_LANES.map((lane) => (
                <button
                  key={`${lane.origin}-${lane.destination}`}
                  type="button"
                  title={lane.why}
                  onClick={() => {
                    setOrigin(lane.origin)
                    setDestination(lane.destination)
                  }}
                  className="rounded-full border border-fog px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-beacon/50 hover:text-beacon"
                >
                  {lane.label}
                </button>
              ))}
            </div>
          </div>

          <Field label="Origin">
            <HubPicker value={origin} onChange={setOrigin} hubs={hubs} exclude={destination} />
          </Field>

          <div className="flex justify-center">
            <button
              type="button"
              aria-label="Swap origin and destination"
              onClick={() => {
                setOrigin(destination)
                setDestination(origin)
              }}
              className="grid size-8 place-items-center rounded-full border border-fog text-muted transition-colors hover:border-beacon/50 hover:text-beacon"
            >
              <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M5 3v10M5 13l-2.5-2.5M11 13V3M11 3l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <Field label="Destination">
            <HubPicker value={destination} onChange={setDestination} hubs={hubs} exclude={origin} />
          </Field>

          {invalid && (
            <p className="text-xs text-alert">Origin and destination must be different hubs.</p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Volume (TEU)">
              <NumberInput value={teu} onChange={setTeu} min={1} max={500} />
            </Field>
            <Field label="Max legs" hint="Deeper searches are slower">
              <NumberInput value={maxHops} onChange={setMaxHops} min={1} max={4} />
            </Field>
          </div>

          <Field label="Optimise for">
            <SegmentedControl value={priority} onChange={setPriority} options={PRIORITIES} />
          </Field>

          <Field label="Modes allowed">
            <CheckboxGroup
              values={modes}
              onChange={setModes}
              options={ALL_MODES.map((mode) => ({
                value: mode,
                label: MODE_LABEL[mode],
                color: MODE_COLOR[mode],
              }))}
            />
          </Field>
          {modes.length === 0 && (
            <p className="text-xs text-alert">Select at least one transport mode.</p>
          )}

          <div className="space-y-3 border-t border-rail-line pt-4">
            <Toggle
              checked={needsReefer}
              onChange={setNeedsReefer}
              label="Refrigerated cargo"
              hint="Every port of call must offer reefer plugs"
            />
            <Toggle
              checked={needsHazmat}
              onChange={setNeedsHazmat}
              label="Hazardous goods"
              hint="Every port of call must be hazmat cleared"
            />
            <Toggle
              checked={avoidDisrupted}
              onChange={setAvoidDisrupted}
              label="Avoid disrupted hubs"
              hint="Skip anywhere a live disruption is doing material damage"
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={invalid || modes.length === 0 || search.isPending}
          >
            {search.isPending ? (
              <>
                <Spinner className="size-3.5" /> Searching the graph
              </>
            ) : (
              'Find routes'
            )}
          </Button>

          {search.data && search.data.blocked_hubs.length > 0 && (
            <p className="text-xs leading-relaxed text-faint">
              Avoiding {search.data.blocked_hubs.length} disrupted hub
              {search.data.blocked_hubs.length === 1 ? '' : 's'}:{' '}
              <span className="font-mono">{search.data.blocked_hubs.join(', ')}</span>
            </p>
          )}
        </form>

        {/* -------------------------------------------------------- results */}
        <div className="min-w-0 space-y-5">
          <div className="relative h-[320px] overflow-hidden rounded-card border border-rail-line bg-hull/60 sm:h-[400px]">
            <Globe
              markers={markers}
              arcs={backgroundArcs}
              highlight={highlight}
              autoRotate={!shown}
              focus={
                shown && shown.hubs.length > 0
                  ? {
                      lat: (shown.hubs[0].lat + shown.hubs[shown.hubs.length - 1].lat) / 2,
                      lon: (shown.hubs[0].lon + shown.hubs[shown.hubs.length - 1].lon) / 2,
                    }
                  : null
              }
              className="size-full"
            />
            {shown && (
              <div className="glass pointer-events-none absolute bottom-4 left-4 rounded-lg px-3.5 py-2.5">
                <p className="label-caps">Showing</p>
                <p className="mt-0.5 font-mono text-sm">
                  {shown.hubs.map((hub) => hub.code).join(' → ')}
                </p>
              </div>
            )}
          </div>

          {search.isError ? (
            <ErrorState error={search.error} onRetry={runSearch} />
          ) : search.isPending ? (
            <SkeletonCards count={3} lines={3} />
          ) : !search.data ? (
            <EmptyState
              title="Pick two hubs to begin"
              description="Choose an origin and a destination, then run the search. Try Nhava Sheva to Rotterdam — it is the lane the Suez closure hits hardest."
            />
          ) : options.length === 0 ? (
            <EmptyState
              title="No route matches these constraints"
              description={search.data.suggestion ?? 'Try relaxing one of the constraints.'}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {maxHops < 4 && (
                    <Button variant="outline" size="sm" onClick={() => setMaxHops(4)}>
                      Allow 4 legs
                    </Button>
                  )}
                  {avoidDisrupted && (
                    <Button variant="outline" size="sm" onClick={() => setAvoidDisrupted(false)}>
                      Include disrupted hubs
                    </Button>
                  )}
                  {modes.length < ALL_MODES.length && (
                    <Button variant="outline" size="sm" onClick={() => setModes(ALL_MODES)}>
                      Allow all modes
                    </Button>
                  )}
                </div>
              }
            />
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-sm text-muted">
                  <span className="font-medium text-ink">{options.length}</span> route
                  {options.length === 1 ? '' : 's'} found, ranked by{' '}
                  {PRIORITIES.find((item) => item.value === priority)?.label.toLowerCase()}
                </p>
                <p className="text-xs text-faint">Hover a route to draw it</p>
              </div>

              <div className="space-y-3">
                {options.map((option, index) => (
                  <RouteCard
                    key={`${option.hubs.map((hub) => hub.code).join('-')}-${index}`}
                    option={option}
                    rank={index}
                    best={options[0]}
                    teu={teu}
                    onHover={() => setHovered(index)}
                    onLeave={() => setHovered(null)}
                  />
                ))}
              </div>

              {chokepoints.data && chokepoints.data.chokepoints.length > 0 && (
                <Card className="border-warn/25 bg-warn/[0.05]">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 text-warn">⚠</span>
                    <div>
                      <p className="text-sm font-medium">
                        This lane has {chokepoints.data.chokepoints.length} single point
                        {chokepoints.data.chokepoints.length === 1 ? '' : 's'} of failure
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">
                        All {chokepoints.data.total_routes} viable routes between {origin} and{' '}
                        {destination} pass through{' '}
                        <span className="font-medium text-warn">
                          {chokepoints.data.chokepoints.map((hub) => hub.name).join(', ')}
                        </span>
                        . No rerouting avoids them.
                      </p>
                    </div>
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function RouteCard({
  option,
  rank,
  best,
  teu,
  onHover,
  onLeave,
}: {
  option: RouteOption
  rank: number
  best: RouteOption
  teu: number
  onHover: () => void
  onLeave: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const costDelta = option.cost_usd_per_teu - best.cost_usd_per_teu
  const timeDelta = option.transit_days - best.transit_days

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(rank * 0.05, 0.3) }}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
    >
      <Card className="transition-colors hover:border-beacon/40">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {rank === 0 && (
                <Badge className="border-beacon/30 bg-beacon/10 text-beacon">Best</Badge>
              )}
              <span className="text-xs text-faint">
                {option.hops} leg{option.hops === 1 ? '' : 's'} · {km(option.distance_km)}
              </span>
            </div>

            {/* The itinerary, as a chain of codes with the mode of each leg. */}
            <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-2">
              {option.hubs.map((hub, index) => (
                <span key={`${hub.code}-${index}`} className="flex items-center gap-1.5">
                  <span className="font-mono text-sm">{hub.code}</span>
                  {index < option.legs.length && (
                    <span
                      className={`rounded border px-1.5 py-px text-[10px] ${MODE_CLASS[option.legs[index].mode]}`}
                      title={`${MODE_LABEL[option.legs[index].mode]} · ${option.legs[index].carrier}`}
                    >
                      {MODE_LABEL[option.legs[index].mode]}
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>

          <div className="text-right">
            <p className="tabular text-xl font-semibold">{usd(option.cost_usd_per_teu)}</p>
            <p className="text-xs text-faint">per TEU</p>
            {rank > 0 && (
              <p className={`tabular mt-1 text-xs ${costDelta > 0 ? 'text-alert' : 'text-good'}`}>
                {costDelta > 0 ? '+' : ''}
                {usd(costDelta)}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 border-t border-rail-line pt-4 sm:grid-cols-4">
          <Stat
            label="Transit"
            value={`${option.transit_days.toFixed(1)}d`}
            hint={rank > 0 ? `${timeDelta > 0 ? '+' : ''}${timeDelta.toFixed(1)}d vs best` : undefined}
          />
          <Stat label="Emissions" value={co2(option.co2_kg_per_teu)} hint="per TEU" />
          <Stat
            label="On time"
            value={percent(option.reliability)}
            tone={option.reliability > 0.8 ? 'good' : option.reliability > 0.65 ? 'warn' : 'alert'}
          />
          <Stat label="Total" value={usd(option.total_cost_usd, { compact: true })} hint={`${teu} TEU`} />
        </div>

        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          className="mt-3 text-xs text-muted transition-colors hover:text-beacon"
        >
          {expanded ? 'Hide legs' : `Show all ${option.legs.length} legs`}
        </button>

        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-3 space-y-1.5">
                {option.legs.map((leg) => (
                  <div
                    key={leg.sequence}
                    className="flex items-center gap-3 rounded-lg border border-rail-line/70 px-3 py-2 text-xs"
                  >
                    <span className={`rounded border px-1.5 py-0.5 ${MODE_CLASS[leg.mode]}`}>
                      {MODE_LABEL[leg.mode]}
                    </span>
                    <span className="font-mono">
                      {leg.from} → {leg.to}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-faint">
                      {leg.carrier} · {leg.departures_per_week.toFixed(1)}×/week
                      {leg.via.length > 0 && ` · transits ${leg.via.join(', ')}`}
                    </span>
                    <span className="tabular shrink-0 text-muted">
                      {duration(leg.transit_hours)} · {usd(leg.cost_usd_per_teu)}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
    </motion.div>
  )
}
