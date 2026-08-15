import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { Badge, Button, SectionHeading } from '../components/ui/primitives'
import { Field, Select, TextInput } from '../components/ui/controls'
import { EmptyState, ErrorState, SkeletonCards } from '../components/ui/states'
import { useShipments } from '../lib/queries'
import { PRIORITY_CLASS, STATUS_CLASS, STATUS_LABEL, date, duration, usd } from '../lib/format'

const PAGE_SIZE = 24

export default function Shipments() {
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('search') ?? '')
  const [skip, setSkip] = useState(0)

  const status = params.get('status') ?? ''
  const priority = params.get('priority') ?? ''
  const origin = params.get('origin') ?? ''
  const atRisk = params.get('at_risk') === 'true'

  const query = useShipments({
    status: status || undefined,
    priority: priority || undefined,
    origin: origin || undefined,
    at_risk: atRisk ? true : undefined,
    search: search || undefined,
    skip,
    limit: PAGE_SIZE,
  })

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next)
    setSkip(0)
  }

  const page = query.data
  const hasFilters = Boolean(status || priority || origin || atRisk || search)

  return (
    <div className="mx-auto max-w-[1400px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Shipment book"
        title="Cargo on the network"
        description="Every booking with its planned itinerary and current exposure. At-risk cargo is anything whose route calls at — or transits — a hub under a live disruption."
        actions={
          hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setParams({})
                setSearch('')
                setSkip(0)
              }}
            >
              Clear filters
            </Button>
          ) : undefined
        }
      />

      <div className="surface-quiet mt-8 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Search">
          <TextInput
            type="search"
            value={search}
            onChange={(value) => {
              setSearch(value)
              setSkip(0)
            }}
            placeholder="Reference, customer or cargo"
          />
        </Field>
        <Field label="Status">
          <Select
            value={status}
            onChange={(value) => setFilter('status', value)}
            options={[
              { value: '', label: 'Any status' },
              { value: 'PLANNED', label: 'Planned' },
              { value: 'IN_TRANSIT', label: 'In transit' },
              { value: 'AT_RISK', label: 'At risk' },
              { value: 'DELIVERED', label: 'Delivered' },
            ]}
          />
        </Field>
        <Field label="Priority">
          <Select
            value={priority}
            onChange={(value) => setFilter('priority', value)}
            options={[
              { value: '', label: 'Any priority' },
              { value: 'STANDARD', label: 'Standard' },
              { value: 'EXPRESS', label: 'Express' },
              { value: 'CRITICAL', label: 'Critical' },
            ]}
          />
        </Field>
        <Field label="Exposure">
          <Select
            value={atRisk ? 'true' : ''}
            onChange={(value) => setFilter('at_risk', value)}
            options={[
              { value: '', label: 'All cargo' },
              { value: 'true', label: 'Exposed to a disruption' },
            ]}
          />
        </Field>
      </div>

      <div className="mt-6">
        {query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : query.isPending ? (
          <SkeletonCards count={6} lines={2} />
        ) : !page || page.items.length === 0 ? (
          <EmptyState
            title="No shipments match"
            description={
              search
                ? `Nothing matches “${search}”. References look like SHP-2026-00042.`
                : 'No booking in the network fits these filters. Try widening them.'
            }
            action={
              hasFilters ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setParams({})
                    setSearch('')
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <p className="mb-4 text-sm text-muted">
              <span className="font-medium text-ink">{page.total.toLocaleString()}</span> shipments
              {hasFilters && ' matching'}
              {page.total > PAGE_SIZE && (
                <span className="text-faint">
                  {' '}
                  · showing {skip + 1}–{Math.min(skip + PAGE_SIZE, page.total)}
                </span>
              )}
            </p>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {page.items.map((shipment, index) => (
                <motion.div
                  key={shipment.ref}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: Math.min(index * 0.02, 0.25) }}
                >
                  <Link to={`/shipments/${shipment.ref}`} className="block h-full">
                    <div className="surface h-full p-4 transition-colors hover:border-beacon/40">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs text-beacon">{shipment.ref}</span>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Badge className={STATUS_CLASS[shipment.status]}>
                            {STATUS_LABEL[shipment.status]}
                          </Badge>
                          {shipment.priority !== 'STANDARD' && (
                            <Badge className={PRIORITY_CLASS[shipment.priority]}>
                              {shipment.priority.toLowerCase()}
                            </Badge>
                          )}
                        </div>
                      </div>

                      <p className="mt-3 font-mono text-sm">
                        {shipment.origin_code} → {shipment.destination_code}
                      </p>
                      <p className="mt-1 truncate text-xs text-faint">
                        {shipment.origin_name} to {shipment.destination_name}
                      </p>

                      <div className="mt-3.5 border-t border-rail-line pt-3">
                        <p className="truncate text-sm">{shipment.commodity_name}</p>
                        <p className="mt-0.5 truncate text-xs text-faint">
                          {shipment.customer_name}
                        </p>
                      </div>

                      <div className="tabular mt-3 flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-muted">
                          {shipment.teu} TEU · {shipment.hops} legs
                        </span>
                        <span className="font-medium">
                          {usd(shipment.cargo_value_usd, { compact: true })}
                        </span>
                      </div>
                      <div className="tabular mt-1 flex items-baseline justify-between gap-2 text-[11px] text-faint">
                        <span>Booked {date(shipment.booked_on)}</span>
                        <span>{duration(shipment.planned_transit_hours)} planned</span>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>

            {page.total > PAGE_SIZE && (
              <div className="mt-8 flex items-center justify-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={skip === 0}
                  onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
                >
                  Previous
                </Button>
                <span className="tabular text-xs text-faint">
                  Page {Math.floor(skip / PAGE_SIZE) + 1} of {Math.ceil(page.total / PAGE_SIZE)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={skip + PAGE_SIZE >= page.total}
                  onClick={() => setSkip(skip + PAGE_SIZE)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
