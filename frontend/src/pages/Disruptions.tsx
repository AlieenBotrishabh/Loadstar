import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Globe } from '../components/globe/Globe'
import { hubsToMarkers, legsToArcs, routeToArcs } from '../components/globe/adapters'
import { Badge, Button, Card, MeterBar, SectionHeading, Stat } from '../components/ui/primitives'
import { Field, HubPicker } from '../components/ui/controls'
import { EmptyState, ErrorState, Skeleton, SkeletonCards, Spinner } from '../components/ui/states'
import {
  useBlastRadius,
  useDisruptions,
  useHubs,
  useLegs,
  useRouteComparison,
} from '../lib/queries'
import { co2, compact, date, dateRange, percent, severityClass, signedDays, signedUsd, usd } from '../lib/format'
import type { BlastRadius } from '../lib/types'

export default function DisruptionsPage() {
  const [params, setParams] = useSearchParams()
  const disruptionsQuery = useDisruptions()
  const hubsQuery = useHubs()
  const legsQuery = useLegs({ limit: 380 })

  const selectedId = params.get('id')
  const blastQuery = useBlastRadius(selectedId)
  const comparison = useRouteComparison()

  const [origin, setOrigin] = useState(params.get('origin') ?? 'INNSA')
  const [destination, setDestination] = useState(params.get('destination') ?? 'NLRTM')

  const disruptions = disruptionsQuery.data ?? []
  const selected = blastQuery.data

  // Default to the most severe live disruption so the page opens on something
  // worth looking at rather than an instruction to pick one.
  useEffect(() => {
    if (selectedId || disruptions.length === 0) return
    const worst = disruptions.find((item) => item.active) ?? disruptions[0]
    setParams({ id: worst.id }, { replace: true })
  }, [disruptions, selectedId, setParams])

  const runComparison = () => {
    if (!selectedId || origin === destination) return
    comparison.mutate({
      request: { origin, destination, teu: 12, max_hops: 4, avoid_disrupted: false },
      disruptionIds: [selectedId],
    })
  }

  const hubs = hubsQuery.data ?? []
  const backgroundArcs = useMemo(() => legsToArcs(legsQuery.data ?? []), [legsQuery.data])

  const markers = useMemo(() => {
    const base = hubsToMarkers(hubs)
    if (!selected) return base
    const affected = new Set(selected.affected_hub_codes)
    // Everything not caught up in this disruption dims back, so the eye goes
    // to the hubs that are actually in trouble.
    return base.map((marker) =>
      affected.has(marker.code)
        ? { ...marker, color: '#ff5c72', alert: true }
        : { ...marker, color: '#39476b', alert: false },
    )
  }, [hubs, selected])

  const highlight = useMemo(() => {
    const result = comparison.data
    if (!result) return []
    const arcs = []
    if (result.baseline) arcs.push(...routeToArcs(result.baseline, '#626d8d'))
    if (result.alternative) arcs.push(...routeToArcs(result.alternative, '#38e5d4'))
    return arcs
  }, [comparison.data])

  if (disruptionsQuery.isError) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-20 sm:px-8">
        <ErrorState error={disruptionsQuery.error} onRetry={() => disruptionsQuery.refetch()} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Disruption simulator"
        title="Break something. See what it costs."
        description="Pick a disruption to fan out from it: every container standing behind it, rolled up by market, cargo type and customer. Then re-plan a lane through it and price the difference."
      />

      <div className="mt-8 grid gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* ------------------------------------------------------ selector */}
        <div className="h-fit lg:sticky lg:top-20">
          <p className="label-caps mb-3">Scenarios</p>
          {disruptionsQuery.isPending ? (
            <SkeletonCards count={4} lines={2} />
          ) : (
            <div className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
              {disruptions.map((disruption) => {
                const active = disruption.id === selectedId
                return (
                  <button
                    key={disruption.id}
                    type="button"
                    onClick={() => {
                      setParams({ id: disruption.id })
                      comparison.reset()
                    }}
                    className={`w-full rounded-card border p-3.5 text-left transition-all duration-200 ${
                      active
                        ? 'border-beacon/50 bg-beacon/[0.07]'
                        : 'border-rail-line bg-hull/50 hover:border-fog'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge className={severityClass(disruption.severity)}>
                        S{disruption.severity}
                      </Badge>
                      <span
                        className={`text-[11px] ${
                          disruption.status === 'ACTIVE'
                            ? 'text-alert'
                            : disruption.status === 'FORECAST'
                              ? 'text-warn'
                              : 'text-faint'
                        }`}
                      >
                        {disruption.status.toLowerCase()}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{disruption.name}</p>
                    <p className="mt-1 text-[11px] text-faint">
                      {disruption.affected_hubs.length} hubs · {date(disruption.starts_on)}
                    </p>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* -------------------------------------------------------- detail */}
        <div className="min-w-0 space-y-5">
          <div className="relative h-[340px] overflow-hidden rounded-card border border-rail-line bg-hull/60 sm:h-[420px]">
            <Globe
              markers={markers}
              arcs={backgroundArcs}
              highlight={highlight}
              autoRotate={!comparison.data}
              focus={
                selected && selected.affected_hubs.length > 0
                  ? { lat: selected.affected_hubs[0].lat, lon: selected.affected_hubs[0].lon }
                  : null
              }
              className="size-full"
            />
            {comparison.data && (
              <div className="glass absolute bottom-4 left-4 space-y-1.5 rounded-lg px-3.5 py-2.5">
                <p className="flex items-center gap-2 text-[11px] text-faint">
                  <span className="h-px w-4 bg-faint" /> Original route
                </p>
                <p className="flex items-center gap-2 text-[11px] text-beacon">
                  <span className="h-px w-4 bg-beacon" /> Reroute
                </p>
              </div>
            )}
          </div>

          {blastQuery.isPending && selectedId ? (
            <BlastSkeleton />
          ) : blastQuery.isError ? (
            <ErrorState error={blastQuery.error} onRetry={() => blastQuery.refetch()} />
          ) : selected ? (
            <>
              <BlastRadiusPanel blast={selected} />

              {/* ------------------------------------------ reroute pricing */}
              <Card>
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="label-caps text-beacon">Price the reroute</p>
                    <h3 className="mt-1.5 text-lg font-semibold">
                      What does this cost on a lane you care about?
                    </h3>
                    <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-muted">
                      The same route query runs twice — once with the network healthy, once with
                      this disruption's hubs blocked. One changed parameter, two answers.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <Field label="From">
                    <HubPicker
                      value={origin}
                      onChange={setOrigin}
                      hubs={hubs}
                      exclude={destination}
                    />
                  </Field>
                  <Field label="To">
                    <HubPicker
                      value={destination}
                      onChange={setDestination}
                      hubs={hubs}
                      exclude={origin}
                    />
                  </Field>
                  <Button
                    onClick={runComparison}
                    disabled={comparison.isPending || origin === destination}
                  >
                    {comparison.isPending ? <Spinner className="size-3.5" /> : 'Compare'}
                  </Button>
                </div>

                <AnimatePresence mode="wait">
                  {comparison.isError ? (
                    <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                      <ErrorState
                        className="mt-5"
                        error={comparison.error}
                        onRetry={runComparison}
                      />
                    </motion.div>
                  ) : comparison.data ? (
                    <motion.div
                      key="result"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      className="mt-5"
                    >
                      <div
                        className={`rounded-card border p-5 ${
                          comparison.data.still_routable
                            ? 'border-warn/30 bg-warn/[0.06]'
                            : 'border-alert/40 bg-alert/[0.08]'
                        }`}
                      >
                        <p className="text-base font-medium">{comparison.data.headline}</p>

                        {comparison.data.delta && (
                          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
                            <Stat
                              label="Extra transit"
                              value={signedDays(comparison.data.delta.transit_days)}
                              tone={comparison.data.delta.transit_days > 0 ? 'alert' : 'good'}
                            />
                            <Stat
                              label="Cost per TEU"
                              value={signedUsd(comparison.data.delta.cost_usd_per_teu)}
                              tone={comparison.data.delta.cost_usd_per_teu > 0 ? 'alert' : 'good'}
                            />
                            <Stat
                              label="Extra emissions"
                              value={`${comparison.data.delta.co2_kg_per_teu > 0 ? '+' : ''}${co2(
                                comparison.data.delta.co2_kg_per_teu,
                              )}`}
                            />
                            <Stat
                              label="Extra legs"
                              value={
                                comparison.data.delta.hops > 0
                                  ? `+${comparison.data.delta.hops}`
                                  : String(comparison.data.delta.hops)
                              }
                            />
                          </div>
                        )}

                        <div className="mt-5 grid gap-4 border-t border-current/10 pt-5 sm:grid-cols-2">
                          <RouteSummary
                            label="Network healthy"
                            option={comparison.data.baseline}
                            tone="muted"
                          />
                          <RouteSummary
                            label={`With ${selected.name}`}
                            option={comparison.data.alternative}
                            tone="beacon"
                            emptyMessage="No route survives within four legs. This lane is cut."
                          />
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </Card>
            </>
          ) : (
            <EmptyState
              title="Pick a scenario"
              description="Choose a disruption on the left to see everything standing behind it."
            />
          )}
        </div>
      </div>
    </div>
  )
}

function BlastRadiusPanel({ blast }: { blast: BlastRadius }) {
  const maxRegion = Math.max(1, ...blast.by_region.map((row) => row.cargo_value_usd))
  const maxCommodity = Math.max(1, ...blast.by_commodity.map((row) => row.cargo_value_usd))

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className={severityClass(blast.severity)}>Severity {blast.severity}</Badge>
              <Badge>{blast.type}</Badge>
              <span className="text-xs text-faint">{dateRange(blast.starts_on, blast.ends_on)}</span>
            </div>
            <h3 className="mt-3 text-2xl font-semibold">{blast.name}</h3>
            <p className="mt-1.5 text-sm text-muted">{blast.headline}</p>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-faint">{blast.note}</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-5 border-t border-rail-line pt-5 sm:grid-cols-4">
          <Stat label="Boxes exposed" value={blast.exposed_shipments} tone="alert" />
          <Stat label="TEU held up" value={compact(blast.exposed_teu)} />
          <Stat
            label="Cargo value"
            value={usd(blast.exposed_cargo_value_usd, { compact: true })}
            tone="alert"
          />
          <Stat
            label="Time-critical"
            value={blast.exposed_critical}
            tone={blast.exposed_critical > 0 ? 'warn' : 'default'}
            hint="of the exposed cargo"
          />
        </div>

        <div className="mt-5 border-t border-rail-line pt-4">
          <p className="label-caps mb-2.5">Hubs affected</p>
          <div className="flex flex-wrap gap-2">
            {blast.affected_hubs.map((hub) => (
              <span
                key={hub.code}
                className="inline-flex items-center gap-2 rounded-lg border border-alert/25 bg-alert/[0.07] px-2.5 py-1.5 text-xs"
              >
                <span className="font-mono text-alert">{hub.code}</span>
                <span className="text-muted">{hub.name}</span>
                <span className="tabular text-faint">-{hub.impact_pct}%</span>
              </span>
            ))}
          </div>
        </div>
      </Card>

      {blast.exposed_shipments === 0 ? (
        <EmptyState
          title="Nothing is currently routed through this"
          description="No live shipment calls at or transits these hubs. If this scenario went active tomorrow it would still bite — use the reroute comparison below to see how hard."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <p className="label-caps mb-4">Where the cargo was going</p>
            <div className="space-y-3.5">
              {blast.by_region.slice(0, 6).map((row) => (
                <div key={row.code}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span>{row.name}</span>
                    <span className="tabular text-muted">
                      {usd(row.cargo_value_usd, { compact: true })}
                    </span>
                  </div>
                  <MeterBar value={row.cargo_value_usd} max={maxRegion} />
                  <p className="mt-1 text-[11px] text-faint">
                    {row.shipments} shipments · {compact(row.teu)} TEU
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <p className="label-caps mb-4">What is in the boxes</p>
            <div className="space-y-3.5">
              {blast.by_commodity.slice(0, 6).map((row) => (
                <div key={row.sku}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate">{row.name}</span>
                      {row.shelf_life_days !== null && row.shelf_life_days <= 45 && (
                        <Badge className="border-alert/30 bg-alert/10 text-alert">
                          {row.shelf_life_days}d shelf life
                        </Badge>
                      )}
                    </span>
                    <span className="tabular shrink-0 text-muted">
                      {usd(row.cargo_value_usd, { compact: true })}
                    </span>
                  </div>
                  <MeterBar
                    value={row.cargo_value_usd}
                    max={maxCommodity}
                    color={
                      row.shelf_life_days !== null && row.shelf_life_days <= 45
                        ? 'var(--color-alert)'
                        : 'var(--color-signal)'
                    }
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <p className="label-caps mb-4">Customers to call, worst first</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-rail-line text-left">
                    <th className="pb-2 font-normal text-faint">Customer</th>
                    <th className="pb-2 font-normal text-faint">Segment</th>
                    <th className="pb-2 text-right font-normal text-faint">Boxes</th>
                    <th className="pb-2 text-right font-normal text-faint">TEU</th>
                    <th className="pb-2 text-right font-normal text-faint">Value held</th>
                  </tr>
                </thead>
                <tbody>
                  {blast.by_customer.slice(0, 8).map((row) => (
                    <tr key={row.id} className="border-b border-rail-line/50 last:border-0">
                      <td className="py-2.5">{row.name}</td>
                      <td className="py-2.5 text-muted">{row.segment}</td>
                      <td className="tabular py-2.5 text-right">{row.shipments}</td>
                      <td className="tabular py-2.5 text-right">{row.teu}</td>
                      <td className="tabular py-2.5 text-right font-medium">
                        {usd(row.cargo_value_usd, { compact: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <p className="label-caps">Worst affected shipments</p>
              <Link to="/shipments?at_risk=true" className="text-xs text-beacon hover:underline">
                All at-risk cargo →
              </Link>
            </div>
            <div className="space-y-2">
              {blast.shipments.slice(0, 6).map((shipment) => (
                <Link
                  key={shipment.ref}
                  to={`/shipments/${shipment.ref}`}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-rail-line/70 px-3 py-2.5 transition-colors hover:border-beacon/40"
                >
                  <span className="font-mono text-xs text-beacon">{shipment.ref}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">
                    {shipment.origin_code} → {shipment.destination_code} ·{' '}
                    <span className="text-muted">{shipment.commodity_name}</span>
                  </span>
                  <span className="text-xs text-faint">{shipment.customer_name}</span>
                  <span className="tabular text-sm font-medium">
                    {usd(shipment.cargo_value_usd, { compact: true })}
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

function RouteSummary({
  label,
  option,
  tone,
  emptyMessage,
}: {
  label: string
  option: { hubs: { code: string }[]; transit_days: number; cost_usd_per_teu: number; reliability: number } | null
  tone: 'muted' | 'beacon'
  emptyMessage?: string
}) {
  return (
    <div>
      <p className={`label-caps ${tone === 'beacon' ? 'text-beacon' : ''}`}>{label}</p>
      {option ? (
        <>
          <p className="mt-2 font-mono text-sm break-words">
            {option.hubs.map((hub) => hub.code).join(' → ')}
          </p>
          <p className="tabular mt-2 text-sm text-muted">
            {option.transit_days.toFixed(1)} days · {usd(option.cost_usd_per_teu)}/TEU ·{' '}
            {percent(option.reliability)} on time
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-alert">{emptyMessage ?? 'No route found.'}</p>
      )}
    </div>
  )
}

function BlastSkeleton() {
  return (
    <div className="space-y-5">
      <div className="surface p-5">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="mt-3 h-8 w-72" />
        <Skeleton className="mt-2 h-3 w-full max-w-lg" />
        <div className="mt-6 grid grid-cols-2 gap-5 border-t border-rail-line pt-5 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index}>
              <Skeleton className="mb-2 h-2.5 w-16" />
              <Skeleton className="h-7 w-20" />
            </div>
          ))}
        </div>
      </div>
      <SkeletonCards count={2} lines={4} />
    </div>
  )
}
