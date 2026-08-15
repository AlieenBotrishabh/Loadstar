import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Globe } from '../components/globe/Globe'
import { pointsToMarkers } from '../components/globe/adapters'
import { Badge, Button, Card, DataRow, Stat } from '../components/ui/primitives'
import { ErrorState, Skeleton } from '../components/ui/states'
import { useShipment } from '../lib/queries'
import { PRIORITY_CLASS, STATUS_CLASS, STATUS_LABEL, co2, date, duration, usd } from '../lib/format'
import type { GlobeArc } from '../components/globe/types'

export default function ShipmentDetail() {
  const { ref } = useParams<{ ref: string }>()
  const query = useShipment(ref)
  const shipment = query.data

  const markers = useMemo(() => {
    if (!shipment) return []
    return [
      ...pointsToMarkers(shipment.itinerary, '#38e5d4'),
      ...pointsToMarkers(shipment.transits, '#ffb545', true),
    ]
  }, [shipment])

  const arcs = useMemo<GlobeArc[]>(() => {
    if (!shipment) return []
    const stops = shipment.itinerary
    return stops.slice(0, -1).map((stop, index) => ({
      id: `${stop.code}-${stops[index + 1].code}`,
      from: { lat: stop.lat, lon: stop.lon },
      to: { lat: stops[index + 1].lat, lon: stops[index + 1].lon },
      mode: 'SEA' as const,
      color: '#38e5d4',
    }))
  }, [shipment])

  if (query.isError) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-20 sm:px-8">
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
        <div className="mt-6 text-center">
          <Link to="/shipments">
            <Button variant="ghost">Back to all shipments</Button>
          </Link>
        </div>
      </div>
    )
  }

  if (query.isPending || !shipment) {
    return (
      <div className="mx-auto max-w-[1200px] space-y-5 px-5 py-10 sm:px-8">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-[300px] w-full rounded-card" />
        <div className="grid gap-5 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-56 rounded-card" />
          ))}
        </div>
      </div>
    )
  }

  const deadlineHours = shipment.deadline_days * 24
  const slack = deadlineHours - shipment.planned_transit_hours
  const tight = slack < 48

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8">
      <Link
        to="/shipments"
        className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-beacon"
      >
        ← All shipments
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-beacon">{shipment.ref}</p>
          <h1 className="mt-2 text-3xl font-semibold">
            {shipment.origin_name}{' '}
            <span className="text-faint">to</span> {shipment.destination_name}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {shipment.customer_name} · {shipment.customer_segment} · booked{' '}
            {date(shipment.booked_on)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge className={STATUS_CLASS[shipment.status]}>{STATUS_LABEL[shipment.status]}</Badge>
          <Badge className={PRIORITY_CLASS[shipment.priority]}>
            {shipment.priority.toLowerCase()}
          </Badge>
        </div>
      </div>

      {shipment.disruptions.length > 0 && (
        <div className="mt-6 rounded-card border border-alert/30 bg-alert/[0.07] p-5">
          <p className="label-caps text-alert">This shipment is exposed</p>
          <div className="mt-3 space-y-3">
            {shipment.disruptions.map((disruption) => (
              <div key={`${disruption.id}-${disruption.hub_code}`}>
                <p className="text-sm font-medium">
                  {disruption.name}{' '}
                  <span className="font-normal text-muted">at {disruption.hub_name}</span>
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">{disruption.headline}</p>
                <Link
                  to={`/disruptions?id=${disruption.id}&origin=${shipment.origin_code}&destination=${shipment.destination_code}`}
                  className="mt-1.5 inline-block text-xs text-beacon hover:underline"
                >
                  Price the reroute →
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 h-[300px] overflow-hidden rounded-card border border-rail-line bg-hull/60 sm:h-[360px]">
        <Globe
          markers={markers}
          arcs={[]}
          highlight={arcs}
          autoRotate={false}
          focus={
            shipment.itinerary.length > 0
              ? {
                  lat:
                    (shipment.itinerary[0].lat +
                      shipment.itinerary[shipment.itinerary.length - 1].lat) /
                    2,
                  lon:
                    (shipment.itinerary[0].lon +
                      shipment.itinerary[shipment.itinerary.length - 1].lon) /
                    2,
                }
              : null
          }
          className="size-full"
        />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <p className="label-caps mb-4">Planned itinerary</p>
          <ol className="relative space-y-0">
            {shipment.itinerary.map((stop, index) => {
              const last = index === shipment.itinerary.length - 1
              return (
                <li key={`${stop.code}-${index}`} className="relative flex gap-4 pb-6 last:pb-0">
                  {!last && (
                    <span className="absolute top-3 left-[7px] h-full w-px bg-linear-to-b from-beacon/60 to-beacon/10" />
                  )}
                  <span
                    className={`relative z-10 mt-1.5 size-3.5 shrink-0 rounded-full border-2 ${
                      index === 0 || last
                        ? 'border-beacon bg-abyss'
                        : 'border-fog bg-deck'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {stop.name}
                      <span className="font-mono text-xs text-beacon">{stop.code}</span>
                      {index === 0 && <span className="label-caps">Origin</span>}
                      {last && <span className="label-caps">Destination</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-faint">
                      {stop.city}, {stop.country}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>

          {shipment.transits.length > 0 && (
            <div className="mt-2 rounded-lg border border-warn/25 bg-warn/[0.05] p-3.5">
              <p className="label-caps text-warn">Transits without calling</p>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                This service passes through{' '}
                <span className="font-medium text-ink">
                  {shipment.transits.map((point) => point.name).join(', ')}
                </span>{' '}
                without discharging. The route never lists them as stops, but a closure there stops
                this cargo — which is exactly the relationship the graph records and a legs table
                cannot.
              </p>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <p className="label-caps mb-4">The booking</p>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Volume" value={`${shipment.teu} TEU`} />
              <Stat label="Value" value={usd(shipment.cargo_value_usd, { compact: true })} />
            </div>
            <div className="mt-4 border-t border-rail-line pt-2">
              <DataRow label="Cargo">{shipment.commodity_name}</DataRow>
              <DataRow label="Category">{shipment.commodity_category}</DataRow>
              {shipment.commodity_reefer && <DataRow label="Handling">Refrigerated</DataRow>}
              {shipment.commodity_hazmat && <DataRow label="Handling">Hazardous</DataRow>}
              {shipment.shelf_life_days !== null && (
                <DataRow label="Shelf life">
                  <span className={shipment.shelf_life_days <= 45 ? 'text-alert' : undefined}>
                    {shipment.shelf_life_days} days
                  </span>
                </DataRow>
              )}
            </div>
          </Card>

          <Card>
            <p className="label-caps mb-4">Plan</p>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Transit" value={duration(shipment.planned_transit_hours)} />
              <Stat
                label="Slack"
                value={duration(Math.abs(slack))}
                tone={slack < 0 ? 'alert' : tight ? 'warn' : 'good'}
                hint={slack < 0 ? 'past deadline' : 'before deadline'}
              />
            </div>
            <div className="mt-4 border-t border-rail-line pt-2">
              <DataRow label="Legs">{shipment.hops}</DataRow>
              <DataRow label="Deadline">{shipment.deadline_days} days</DataRow>
              <DataRow label="Cost per TEU">{usd(shipment.planned_cost_usd_per_teu)}</DataRow>
              <DataRow label="Emissions">{co2(shipment.planned_co2_kg_per_teu)}/TEU</DataRow>
            </div>
          </Card>

          <Link
            to={`/route?origin=${shipment.origin_code}&destination=${shipment.destination_code}`}
            className="block"
          >
            <Button variant="outline" className="w-full">
              Re-plan this lane
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
