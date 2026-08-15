import { useMemo, useState } from 'react'
import { Badge, Card, SectionHeading } from '../components/ui/primitives'
import { Reveal } from '../components/ui/Reveal'
import { ErrorState, Skeleton } from '../components/ui/states'
import { useQueryCatalogue } from '../lib/queries'

/**
 * The page that explains the model and shows the queries.
 *
 * The Cypher is fetched from /api/meta/queries rather than pasted in here,
 * which means it is read off the query modules the service actually executes.
 * A page documenting queries that had quietly drifted from the real ones would
 * be worse than no page.
 */
export default function DataModel() {
  const catalogue = useQueryCatalogue()
  const [group, setGroup] = useState<string>('All')

  const groups = useMemo(() => {
    if (!catalogue.data) return ['All']
    return ['All', ...Array.from(new Set(catalogue.data.map((entry) => entry.group)))]
  }, [catalogue.data])

  const entries = useMemo(() => {
    if (!catalogue.data) return []
    return group === 'All'
      ? catalogue.data
      : catalogue.data.filter((entry) => entry.group === group)
  }, [catalogue.data, group])

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8">
      <SectionHeading
        eyebrow="Data model"
        title="How the graph is put together"
        description="Labelled nodes, typed relationships, and the queries that traverse them — served straight from the running service, so what you read here is what the app executes."
      />

      {/* ------------------------------------------------------------ schema */}
      <section className="mt-10">
        <Reveal>
          <Card className="overflow-x-auto">
            <p className="label-caps mb-5">Nodes and relationships</p>
            <SchemaDiagram />
          </Card>
        </Reveal>

        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {DESIGN_NOTES.map((note, index) => (
            <Reveal key={note.title} delay={index * 0.06}>
              <Card className="h-full">
                <p className="text-sm font-medium">{note.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{note.body}</p>
              </Card>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ----------------------------------------------------------- queries */}
      <section className="mt-16">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">The queries</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                Every statement is a module-level constant with all values passed as parameters.
                There is no string-built Cypher anywhere in the codebase — which is both the only
                safe way to accept user input and what lets the database cache one execution plan
                per statement.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {groups.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setGroup(name)}
                  className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                    group === name
                      ? 'border-beacon/50 bg-beacon/10 text-beacon'
                      : 'border-fog text-muted hover:text-ink'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </Reveal>

        <div className="mt-6 space-y-4">
          {catalogue.isError ? (
            <ErrorState error={catalogue.error} onRetry={() => catalogue.refetch()} />
          ) : catalogue.isPending ? (
            Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="surface p-5">
                <Skeleton className="h-5 w-56" />
                <Skeleton className="mt-3 h-3 w-full max-w-xl" />
                <Skeleton className="mt-5 h-40 w-full" />
              </div>
            ))
          ) : (
            entries.map((entry, index) => (
              <Reveal key={entry.key} delay={Math.min(index * 0.04, 0.2)}>
                <Card className="p-0">
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold">{entry.title}</h3>
                      <Badge>{entry.hops}</Badge>
                      <Badge className="border-signal/30 bg-signal/10 text-signal">
                        {entry.group}
                      </Badge>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted">{entry.summary}</p>
                    {entry.why_graph && (
                      <div className="mt-4 rounded-lg border-l-2 border-beacon/50 bg-beacon/[0.05] py-3 pr-3 pl-4">
                        <p className="label-caps text-beacon">Why not SQL</p>
                        <p className="mt-1.5 text-sm leading-relaxed text-muted">
                          {entry.why_graph}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-rail-line">
                    <div className="flex items-center justify-between px-5 py-2.5">
                      <span className="font-mono text-[11px] text-faint">{entry.key}</span>
                      <CopyButton text={entry.cypher} />
                    </div>
                    <pre className="overflow-x-auto border-t border-rail-line/60 bg-abyss/60 px-5 py-4 font-mono text-[12px] leading-relaxed text-muted">
                      <code>{entry.cypher}</code>
                    </pre>
                  </div>
                </Card>
              </Reveal>
            ))
          )}
        </div>
      </section>
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1600)
        } catch {
          // Clipboard access can be denied; the query is selectable either way.
        }
      }}
      className="text-[11px] text-muted transition-colors hover:text-beacon"
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

const DESIGN_NOTES = [
  {
    title: 'LEG is a relationship, not a node',
    body: 'That is the whole reason -[:LEG*1..4]-> works. Reifying a leg into its own node would double the hop count and make every route query twice as deep for no modelling gain.',
  },
  {
    title: 'Carrier is denormalised onto the leg',
    body: 'Cypher cannot attach a relationship to a relationship, and per-leg carrier filtering has to stay inside the traversal predicate. Carrier-[:SERVES]->Hub is kept alongside it for carrier-level questions.',
  },
  {
    title: 'ROUTED_VIA carries a sequence',
    body: "Each shipment's planned path is stored in order, which turns 'who is affected by this disruption' into a two-hop pattern rather than a route recomputation for every booking.",
  },
  {
    title: 'A leg records what it transits',
    body: 'The via property lists the chokepoints a service passes without calling. It fixes the distance calculation — a great-circle line from Shanghai to Rotterdam crosses Siberia — and it makes a Suez closure break a direct sailing that never touches an Egyptian port.',
  },
]

/** The schema diagram, drawn as inline SVG so it scales and themes with the page. */
function SchemaDiagram() {
  return (
    <svg viewBox="0 0 860 420" className="w-full min-w-[680px]" role="img" aria-label="Graph data model">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M0 0 10 5 0 10z" fill="#4a5c8a" />
        </marker>
      </defs>

      <g
        stroke="#4a5c8a"
        strokeWidth="1.2"
        fill="none"
        markerEnd="url(#arrow)"
        strokeDasharray="0"
      >
        <path d="M150 92 L150 132" />
        <path d="M232 68 L318 68" />
        <path d="M150 196 L150 244" />
        <path d="M232 164 L560 164" />
        <path d="M232 180 L560 236" />
        <path d="M560 300 L232 268" />
        <path d="M150 320 L150 356" />
        <path d="M648 92 L648 132" />
      </g>

      <g fontSize="10" fill="#626d8d" fontFamily="var(--font-mono)">
        <text x="158" y="115">BOOKED</text>
        <text x="245" y="62">CONTAINS</text>
        <text x="158" y="224">ORIGIN / DESTINATION</text>
        <text x="245" y="158">ROUTED_VIA</text>
        <text x="330" y="196">seq: 0..n</text>
        <text x="392" y="290">AFFECTS</text>
        <text x="158" y="346">LOCATED_IN</text>
        <text x="656" y="115">SERVES</text>
      </g>

      <Node x={80} y={40} w={152} label="Customer" fields={['id', 'name', 'segment']} accent="#6d8cff" />
      <Node x={318} y={40} w={168} label="Commodity" fields={['sku', 'reefer', 'hazmat']} accent="#a78bfa" />
      <Node
        x={80}
        y={132}
        w={152}
        label="Shipment"
        fields={['ref', 'teu', 'priority', 'status']}
        accent="#38e5d4"
      />
      <Node
        x={80}
        y={244}
        w={152}
        label="Hub"
        fields={['code ●', 'lat / lon', 'type', 'reefer']}
        accent="#38bdf8"
        emphasis
      />
      <Node x={80} y={356} w={152} label="Region" fields={['code', 'name']} accent="#4a5c8a" />
      <Node
        x={560}
        y={132}
        w={176}
        label="Disruption"
        fields={['id', 'type', 'severity', 'active']}
        accent="#ff5c72"
      />
      <Node x={560} y={40} w={176} label="Carrier" fields={['code', 'mode', 'reliability']} accent="#34d399" />

      {/* The self-loop that carries the whole application. */}
      <g>
        <path
          d="M232 288 C 330 288, 330 344, 232 320"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.6"
          markerEnd="url(#arrow)"
        />
        <rect x={296} y={252} width={244} height={92} rx="8" fill="#111729" stroke="#38bdf8" strokeWidth="1" />
        <text x={310} y={272} fontSize="12" fill="#38bdf8" fontFamily="var(--font-mono)" fontWeight="600">
          LEG
        </text>
        <text x={310} y={290} fontSize="10.5" fill="#97a2c4" fontFamily="var(--font-mono)">
          mode, carrier, transit_hours
        </text>
        <text x={310} y={306} fontSize="10.5" fill="#97a2c4" fontFamily="var(--font-mono)">
          cost_usd_per_teu, co2_kg_per_teu
        </text>
        <text x={310} y={322} fontSize="10.5" fill="#97a2c4" fontFamily="var(--font-mono)">
          capacity_teu, reliability, via[]
        </text>
        <text x={310} y={338} fontSize="10" fill="#626d8d" fontFamily="var(--font-mono)">
          Hub → Hub · the traversal edge
        </text>
      </g>
    </svg>
  )
}

function Node({
  x,
  y,
  w,
  label,
  fields,
  accent,
  emphasis = false,
}: {
  x: number
  y: number
  w: number
  label: string
  fields: string[]
  accent: string
  emphasis?: boolean
}) {
  const height = 26 + fields.length * 15
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={height}
        rx="8"
        fill={emphasis ? '#131c33' : '#111729'}
        stroke={accent}
        strokeWidth={emphasis ? 1.6 : 1}
      />
      <text x={x + 12} y={y + 19} fontSize="12.5" fill={accent} fontWeight="600" fontFamily="var(--font-mono)">
        {label}
      </text>
      {fields.map((field, index) => (
        <text
          key={field}
          x={x + 12}
          y={y + 36 + index * 15}
          fontSize="10.5"
          fill="#97a2c4"
          fontFamily="var(--font-mono)"
        >
          {field}
        </text>
      ))}
    </g>
  )
}
