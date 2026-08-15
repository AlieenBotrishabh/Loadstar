import { Link } from 'react-router-dom'
import { Badge, Card, MeterBar, SectionHeading, Stat } from '../components/ui/primitives'
import { Reveal } from '../components/ui/Reveal'
import { EmptyState, ErrorState, SkeletonCards } from '../components/ui/states'
import { useCarriers, useCoload, useFragileHubs, useModeSplit, useTradeFlows } from '../lib/queries'
import { MODE_CLASS, MODE_COLOR, MODE_LABEL, compact, co2, duration, percent, usd } from '../lib/format'

export default function Insights() {
  const fragile = useFragileHubs(10)
  const coload = useCoload(12)
  const carriers = useCarriers()
  const flows = useTradeFlows(10)
  const modes = useModeSplit()

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Insights"
        title="What the shape of the network tells you"
        description="Four questions you can only answer by looking at the edges: where dependency concentrates, which bookings could travel together, how the modes actually compare, and where the volume flows."
      />

      {/* ------------------------------------------------------ fragile hubs */}
      <section className="mt-10">
        <Reveal>
          <div className="mb-5">
            <h2 className="text-xl font-semibold">Fragile hubs</h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
              Ranked by cargo value at stake divided by the number of onward destinations. A hub
              holding a lot of value with two ways out is a far worse place for something to go
              wrong than a busier one with twenty.
            </p>
          </div>
        </Reveal>

        {fragile.isError ? (
          <ErrorState error={fragile.error} onRetry={() => fragile.refetch()} />
        ) : fragile.isPending ? (
          <SkeletonCards count={3} lines={3} />
        ) : fragile.data.length === 0 ? (
          <EmptyState
            title="No live cargo on the network"
            description="Fragility is measured against shipments currently in motion. Seed the graph to populate it."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {fragile.data.map((hub, index) => {
              const worst = fragile.data[0].fragility_score
              return (
                <Reveal key={hub.code} delay={Math.min(index * 0.05, 0.3)}>
                  <Card className="h-full">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{hub.name}</p>
                        <p className="mt-0.5 truncate text-xs text-faint">
                          {hub.city}, {hub.country}
                        </p>
                      </div>
                      <span className="font-mono text-xs text-beacon">{hub.code}</span>
                    </div>

                    {hub.active_disruptions > 0 && (
                      <Badge className="mt-3 border-alert/30 bg-alert/10 text-alert">
                        Live disruption
                      </Badge>
                    )}

                    <div className="mt-4">
                      <div className="mb-1.5 flex items-baseline justify-between text-xs">
                        <span className="text-faint">Concentration</span>
                        <span className="tabular text-muted">
                          {usd(hub.cargo_value_usd, { compact: true })} across {hub.onward_hubs}{' '}
                          onward
                        </span>
                      </div>
                      <MeterBar
                        value={hub.fragility_score}
                        max={worst}
                        color={
                          hub.active_disruptions > 0 ? 'var(--color-alert)' : 'var(--color-warn)'
                        }
                      />
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-3 border-t border-rail-line pt-3.5">
                      <Stat label="Boxes" value={hub.live_shipments} />
                      <Stat label="TEU" value={compact(hub.live_teu)} />
                      <Stat label="Ways out" value={hub.onward_hubs} />
                    </div>
                  </Card>
                </Reveal>
              )
            })}
          </div>
        )}
      </section>

      {/* ---------------------------------------------------------- co-load */}
      <section className="mt-16">
        <Reveal>
          <div className="mb-5">
            <h2 className="text-xl font-semibold">Consolidation candidates</h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
              Pairs of live bookings heading for the same port that already share most of their
              route and would still fit in one slot together. Merging them saves a lifting and a
              booking fee.
            </p>
          </div>
        </Reveal>

        {coload.isError ? (
          <ErrorState error={coload.error} onRetry={() => coload.refetch()} />
        ) : coload.isPending ? (
          <SkeletonCards count={3} lines={2} />
        ) : coload.data.length === 0 ? (
          <EmptyState
            title="No consolidation opportunities right now"
            description="No two live bookings share enough of a route and still fit in a single slot. This is what a well-consolidated book looks like."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {coload.data.slice(0, 8).map((pair, index) => (
              <Reveal key={`${pair.first_ref}-${pair.second_ref}`} delay={Math.min(index * 0.04, 0.24)}>
                <Card className="h-full">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm">
                      Both heading for{' '}
                      <span className="font-medium">{pair.destination_name}</span>
                    </span>
                    <Badge className="border-beacon/30 bg-beacon/10 text-beacon">
                      {pair.shared_hubs} shared hubs
                    </Badge>
                  </div>

                  <div className="mt-4 space-y-2">
                    {[
                      { ref: pair.first_ref, teu: pair.first_teu, origin: pair.first_origin, value: pair.first_value, priority: pair.first_priority },
                      { ref: pair.second_ref, teu: pair.second_teu, origin: pair.second_origin, value: pair.second_value, priority: pair.second_priority },
                    ].map((booking) => (
                      <Link
                        key={booking.ref}
                        to={`/shipments/${booking.ref}`}
                        className="flex items-center gap-3 rounded-lg border border-rail-line/70 px-3 py-2 text-xs transition-colors hover:border-beacon/40"
                      >
                        <span className="font-mono text-beacon">{booking.ref}</span>
                        <span className="font-mono text-muted">from {booking.origin}</span>
                        <span className="tabular ml-auto">{booking.teu} TEU</span>
                        <span className="tabular text-faint">
                          {usd(booking.value, { compact: true })}
                        </span>
                      </Link>
                    ))}
                  </div>

                  <p className="tabular mt-3 text-xs text-faint">
                    Combined {pair.combined_teu} TEU · via{' '}
                    <span className="font-mono">{pair.shared_hub_codes.slice(0, 4).join(', ')}</span>
                  </p>
                </Card>
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------- mode split */}
      <section className="mt-16 grid gap-5 lg:grid-cols-2">
        <div>
          <Reveal>
            <div className="mb-5">
              <h2 className="text-xl font-semibold">What each mode actually costs</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Averaged across every service in the network. Per kilometre, air runs about fifteen
                times the cost and thirty times the emissions of sea — which is why the planner
                only reaches for it on critical cargo.
              </p>
            </div>
          </Reveal>

          {modes.isPending ? (
            <SkeletonCards count={2} lines={3} />
          ) : modes.isError ? (
            <ErrorState error={modes.error} onRetry={() => modes.refetch()} />
          ) : (
            <div className="space-y-3">
              {modes.data.map((mode, index) => {
                const maxCost = Math.max(...modes.data.map((row) => row.avg_cost_usd_per_teu))
                return (
                  <Reveal key={mode.mode} delay={index * 0.06}>
                    <Card>
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`rounded border px-2 py-0.5 text-xs ${MODE_CLASS[mode.mode]}`}
                        >
                          {MODE_LABEL[mode.mode]}
                        </span>
                        <span className="text-xs text-faint">{mode.legs} services</span>
                      </div>

                      <div className="mt-4">
                        <MeterBar
                          value={mode.avg_cost_usd_per_teu}
                          max={maxCost}
                          color={MODE_COLOR[mode.mode]}
                        />
                      </div>

                      <div className="mt-4 grid grid-cols-4 gap-3">
                        <Stat label="Cost" value={usd(mode.avg_cost_usd_per_teu)} />
                        <Stat label="Transit" value={duration(mode.avg_transit_hours)} />
                        <Stat label="CO₂" value={co2(mode.avg_co2_kg_per_teu)} />
                        <Stat
                          label="On time"
                          value={percent(mode.avg_reliability)}
                          tone={mode.avg_reliability > 0.9 ? 'good' : 'default'}
                        />
                      </div>
                    </Card>
                  </Reveal>
                )
              })}
            </div>
          )}
        </div>

        {/* ------------------------------------------------------ trade flows */}
        <div>
          <Reveal>
            <div className="mb-5">
              <h2 className="text-xl font-semibold">Where the volume goes</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Two hops out from every booking to the regions its endpoints sit in.
              </p>
            </div>
          </Reveal>

          {flows.isPending ? (
            <SkeletonCards count={1} lines={8} />
          ) : flows.isError ? (
            <ErrorState error={flows.error} onRetry={() => flows.refetch()} />
          ) : flows.data.length === 0 ? (
            <EmptyState title="No trade flows recorded" />
          ) : (
            <Reveal>
              <Card>
                <div className="space-y-4">
                  {flows.data.map((flow) => {
                    const maxTeu = Math.max(...flows.data.map((row) => row.teu))
                    return (
                      <div key={`${flow.from_code}-${flow.to_code}`}>
                        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate">
                            {flow.from_name} <span className="text-faint">→</span> {flow.to_name}
                          </span>
                          <span className="tabular shrink-0 text-muted">
                            {compact(flow.teu)} TEU
                          </span>
                        </div>
                        <MeterBar value={flow.teu} max={maxTeu} color="var(--color-signal)" />
                        <p className="mt-1 text-[11px] text-faint">
                          {flow.shipments} shipments ·{' '}
                          {usd(flow.cargo_value_usd, { compact: true })}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </Card>
            </Reveal>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------- carriers */}
      <section className="mt-16">
        <Reveal>
          <div className="mb-5">
            <h2 className="text-xl font-semibold">Carriers</h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted">
              Stated reliability against what their services actually average once distance is
              accounted for — long hauls accumulate more chances to fall out of schedule.
            </p>
          </div>
        </Reveal>

        {carriers.isPending ? (
          <SkeletonCards count={2} lines={4} />
        ) : carriers.isError ? (
          <ErrorState error={carriers.error} onRetry={() => carriers.refetch()} />
        ) : (
          <Reveal>
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-rail-line text-left">
                    <th className="pb-3 font-normal text-faint">Carrier</th>
                    <th className="pb-3 font-normal text-faint">Mode</th>
                    <th className="pb-3 font-normal text-faint">Base</th>
                    <th className="pb-3 text-right font-normal text-faint">Services</th>
                    <th className="pb-3 text-right font-normal text-faint">Hubs</th>
                    <th className="pb-3 text-right font-normal text-faint">Network</th>
                    <th className="pb-3 text-right font-normal text-faint">Avg cost</th>
                    <th className="pb-3 text-right font-normal text-faint">On time</th>
                  </tr>
                </thead>
                <tbody>
                  {carriers.data.map((carrier) => (
                    <tr key={carrier.code} className="border-b border-rail-line/50 last:border-0">
                      <td className="py-3">
                        <span className="block">{carrier.name}</span>
                        <span className="font-mono text-[11px] text-faint">{carrier.code}</span>
                      </td>
                      <td className="py-3">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${MODE_CLASS[carrier.mode]}`}
                        >
                          {MODE_LABEL[carrier.mode]}
                        </span>
                      </td>
                      <td className="py-3 text-muted">{carrier.hq_country}</td>
                      <td className="tabular py-3 text-right">{carrier.legs}</td>
                      <td className="tabular py-3 text-right">{carrier.hubs_served}</td>
                      <td className="tabular py-3 text-right text-muted">
                        {compact(carrier.network_km)} km
                      </td>
                      <td className="tabular py-3 text-right">
                        {usd(carrier.avg_cost_usd_per_teu)}
                      </td>
                      <td className="tabular py-3 text-right">
                        <span
                          className={
                            carrier.avg_leg_reliability > 0.85
                              ? 'text-good'
                              : carrier.avg_leg_reliability > 0.75
                                ? 'text-warn'
                                : 'text-alert'
                          }
                        >
                          {percent(carrier.avg_leg_reliability)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </Reveal>
        )}
      </section>
    </div>
  )
}
