import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { Globe } from '../components/globe/Globe'
import { hubsToMarkers, legsToArcs } from '../components/globe/adapters'
import { Badge, Button, DataRow, SectionHeading, Stat } from '../components/ui/primitives'
import { Field, Select, TextInput } from '../components/ui/controls'
import { EmptyState, ErrorState, Skeleton, SkeletonCards } from '../components/ui/states'
import { useHub, useHubs, useLegs, useRegions } from '../lib/queries'
import {
  HUB_TYPE_LABEL,
  MODE_CLASS,
  MODE_COLOR,
  MODE_LABEL,
  compact,
  duration,
  km,
  percent,
  usd,
} from '../lib/format'
import type { HubType } from '../lib/types'

export default function NetworkExplorer() {
  const [search, setSearch] = useState('')
  const [region, setRegion] = useState('')
  const [type, setType] = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  const hubsQuery = useHubs({
    search: search || undefined,
    region: region || undefined,
    type: type || undefined,
  })
  const legsQuery = useLegs({ limit: 500 })
  const regionsQuery = useRegions()
  const detailQuery = useHub(selected)

  const hubs = hubsQuery.data ?? []
  const markers = useMemo(() => hubsToMarkers(hubs), [hubs])
  const arcs = useMemo(() => legsToArcs(legsQuery.data ?? []), [legsQuery.data])

  // When a hub is picked, spin the globe to bring it into view.
  const focus = useMemo(() => {
    const hub = hubs.find((candidate) => candidate.code === selected)
    return hub ? { lat: hub.lat, lon: hub.lon } : null
  }, [hubs, selected])

  if (hubsQuery.isError) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-20 sm:px-8">
        <ErrorState error={hubsQuery.error} onRetry={() => hubsQuery.refetch()} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Network"
        title="Every hub, every service"
        description="85 ports, airports, rail and inland terminals connected by the sailings, flights and rail services that actually run between them. Click a hub on the globe or in the list."
      />

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* --------------------------------------------------------- globe */}
        <div className="relative h-[420px] overflow-hidden rounded-card border border-rail-line bg-hull/60 sm:h-[540px] lg:h-[640px]">
          <Globe
            markers={markers}
            arcs={arcs}
            selected={selected}
            onSelect={setSelected}
            focus={focus}
            autoRotate={!selected}
            className="size-full"
          />

          <div className="pointer-events-none absolute top-4 left-4 flex flex-wrap gap-2">
            {(['SEA', 'AIR', 'RAIL', 'INLAND'] as const).map((mode) => (
              <span
                key={mode}
                className="glass inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-muted"
              >
                <span
                  className="size-1.5 rounded-full"
                  style={{ background: MODE_COLOR[mode] }}
                />
                {MODE_LABEL[mode]}
              </span>
            ))}
          </div>

          {legsQuery.isPending && (
            <div className="pointer-events-none absolute right-4 bottom-4">
              <span className="glass rounded-full px-3 py-1.5 text-[11px] text-muted">
                Loading services…
              </span>
            </div>
          )}
        </div>

        {/* ---------------------------------------------------------- panel */}
        <div className="min-w-0">
          <div className="surface-quiet space-y-3 p-4">
            <Field label="Search">
              <TextInput
                type="search"
                value={search}
                onChange={setSearch}
                placeholder="Port, city or code"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Region">
                <Select
                  value={region}
                  onChange={setRegion}
                  options={[
                    { value: '', label: 'All regions' },
                    ...(regionsQuery.data ?? []).map((item) => ({
                      value: item.code,
                      label: `${item.name} (${item.hubs})`,
                    })),
                  ]}
                />
              </Field>
              <Field label="Type">
                <Select
                  value={type}
                  onChange={setType}
                  options={[
                    { value: '', label: 'All types' },
                    ...(Object.keys(HUB_TYPE_LABEL) as HubType[]).map((key) => ({
                      value: key,
                      label: HUB_TYPE_LABEL[key],
                    })),
                  ]}
                />
              </Field>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {selected ? (
              <motion.div
                key="detail"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                className="mt-4"
              >
                <HubPanel
                  query={detailQuery}
                  onClose={() => setSelected(null)}
                />
              </motion.div>
            ) : (
              <motion.div
                key="list"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="mt-4"
              >
                {hubsQuery.isPending ? (
                  <SkeletonCards count={4} lines={2} />
                ) : hubs.length === 0 ? (
                  <EmptyState
                    title="No hub matches those filters"
                    description={
                      search
                        ? `Nothing in the network is called “${search}”. Try a port code like INNSA, or clear the filters.`
                        : 'Try widening the region or type filter.'
                    }
                    action={
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSearch('')
                          setRegion('')
                          setType('')
                        }}
                      >
                        Clear filters
                      </Button>
                    }
                  />
                ) : (
                  <div className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
                    <p className="label-caps sticky top-0 bg-abyss/90 py-2 backdrop-blur">
                      {hubs.length} hubs
                    </p>
                    {hubs.map((hub) => (
                      <button
                        key={hub.code}
                        type="button"
                        onClick={() => setSelected(hub.code)}
                        className="surface-quiet flex w-full items-center gap-3 p-3 text-left transition-colors hover:border-beacon/40"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium">{hub.name}</span>
                            {hub.disruptions.length > 0 && (
                              <span className="size-1.5 shrink-0 rounded-full bg-alert" />
                            )}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-faint">
                            {hub.city}, {hub.country} · {HUB_TYPE_LABEL[hub.type]}
                          </span>
                        </span>
                        <span className="text-right">
                          <span className="block font-mono text-xs text-beacon">{hub.code}</span>
                          <span className="tabular block text-[11px] text-faint">
                            {hub.outbound_legs + hub.inbound_legs} services
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

function HubPanel({
  query,
  onClose,
}: {
  query: ReturnType<typeof useHub>
  onClose: () => void
}) {
  if (query.isPending) {
    return (
      <div className="surface space-y-4 p-5">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-3 w-32" />
        <div className="grid grid-cols-3 gap-3 pt-2">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
        <SkeletonCards count={2} lines={2} />
      </div>
    )
  }

  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  const hub = query.data
  if (!hub) return null

  const activeDisruptions = hub.disruptions.filter((item) => item.active)

  return (
    <div className="surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps">{HUB_TYPE_LABEL[hub.type]}</p>
          <h3 className="mt-1 text-xl font-semibold">{hub.name}</h3>
          <p className="mt-1 text-sm text-muted">
            {hub.city}, {hub.country} · <span className="font-mono text-beacon">{hub.code}</span>
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {hub.reefer && <Badge className="border-inland/30 bg-inland/10 text-inland">Reefer</Badge>}
        {hub.hazmat_cleared && (
          <Badge className="border-warn/30 bg-warn/10 text-warn">Hazmat cleared</Badge>
        )}
        <Badge>{compact(hub.capacity_teu_week)} TEU/week</Badge>
      </div>

      {activeDisruptions.length > 0 && (
        <div className="mt-5 rounded-lg border border-alert/30 bg-alert/[0.07] p-3.5">
          <p className="label-caps text-alert">Live disruption</p>
          {activeDisruptions.map((disruption) => (
            <div key={disruption.id} className="mt-2">
              <p className="text-sm font-medium">{disruption.name}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{disruption.headline}</p>
              <p className="mt-1.5 text-xs text-faint">
                Throughput down {disruption.impact_pct}% · severity {disruption.severity}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 grid grid-cols-3 gap-4 border-y border-rail-line py-4">
        <Stat label="Live boxes" value={hub.live_shipments} />
        <Stat label="TEU" value={compact(hub.live_teu)} />
        <Stat
          label="Value"
          value={usd(hub.live_cargo_value_usd, { compact: true })}
          tone="beacon"
        />
      </div>

      <div className="mt-4">
        <p className="label-caps mb-2">Onward services ({hub.outbound.length})</p>
        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {hub.outbound.length === 0 ? (
            <p className="py-4 text-center text-xs text-faint">
              No outbound services. This hub is a destination only.
            </p>
          ) : (
            hub.outbound
              .slice()
              .sort((a, b) => a.transit_hours - b.transit_hours)
              .map((service) => (
                <div
                  key={`${service.hub_code}-${service.mode}-${service.carrier}`}
                  className="flex items-center gap-3 rounded-lg border border-rail-line/70 px-3 py-2"
                >
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${MODE_CLASS[service.mode]}`}
                  >
                    {MODE_LABEL[service.mode]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{service.hub_name}</span>
                    <span className="block text-[11px] text-faint">
                      {km(service.distance_km)} · {service.carrier}
                      {service.via.length > 0 && ` · via ${service.via.join(', ')}`}
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-right text-xs">
                    <span className="block">{duration(service.transit_hours)}</span>
                    <span className="block text-faint">{usd(service.cost_usd_per_teu)}</span>
                  </span>
                </div>
              ))
          )}
        </div>
      </div>

      <div className="mt-4 border-t border-rail-line pt-4">
        <DataRow label="Inbound services">{hub.inbound.length}</DataRow>
        <DataRow label="Carriers calling">{hub.carriers.length}</DataRow>
        <DataRow label="Avg onward reliability">
          {hub.outbound.length > 0
            ? percent(
                hub.outbound.reduce((total, item) => total + item.reliability, 0) /
                  hub.outbound.length,
                0,
              )
            : '—'}
        </DataRow>
      </div>

      <div className="mt-5 flex gap-2">
        <Link to={`/route?origin=${hub.code}`} className="flex-1">
          <Button variant="outline" size="sm" className="w-full">
            Plan from here
          </Button>
        </Link>
        <Link to={`/shipments?origin=${hub.code}`} className="flex-1">
          <Button variant="ghost" size="sm" className="w-full">
            View cargo
          </Button>
        </Link>
      </div>
    </div>
  )
}
