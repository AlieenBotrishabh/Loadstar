import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion, useScroll, useTransform } from 'motion/react'
import { Globe } from '../components/globe/Globe'
import { hubsToMarkers, legsToArcs } from '../components/globe/adapters'
import { CountUp, Reveal, RevealGroup, RevealItem } from '../components/ui/Reveal'
import { Badge, Button, Card, SectionHeading, Stat } from '../components/ui/primitives'
import { Skeleton } from '../components/ui/states'
import { useDisruptions, useHubs, useLegs, useStats } from '../lib/queries'
import { compact, usd } from '../lib/format'

export default function Landing() {
  const { data: hubs } = useHubs()
  const { data: legs } = useLegs({ limit: 420 })
  const { data: stats, isPending: statsPending } = useStats()
  const { data: disruptions } = useDisruptions('ACTIVE')

  const { scrollY } = useScroll()
  // The hero drifts and fades as you scroll past it, so the globe hands over to
  // the content rather than being cut off mid-frame.
  const heroOpacity = useTransform(scrollY, [0, 520], [1, 0])
  const heroScale = useTransform(scrollY, [0, 520], [1, 1.06])

  const alertCodes = useMemo(
    () =>
      new Set(
        (disruptions ?? []).flatMap((disruption) =>
          disruption.affected_hubs.map((hub) => hub.code),
        ),
      ),
    [disruptions],
  )

  const markers = useMemo(() => hubsToMarkers(hubs ?? [], { alertCodes }), [hubs, alertCodes])
  const arcs = useMemo(() => legsToArcs(legs ?? []), [legs])

  return (
    <div className="relative">
      {/* ---------------------------------------------------------------- hero */}
      <section className="relative min-h-[100svh] overflow-hidden">
        <motion.div
          style={{ opacity: heroOpacity, scale: heroScale }}
          className="absolute inset-0"
        >
          <Globe
            markers={markers}
            arcs={arcs}
            autoRotate
            interactive={false}
            className="size-full"
          />
          {/* Vignette so the headline never sits on a bright arc. */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_18%,var(--color-abyss)_78%)]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-linear-to-t from-abyss to-transparent" />
        </motion.div>

        <div className="relative mx-auto flex min-h-[100svh] max-w-[1400px] flex-col justify-center px-5 pt-24 pb-20 sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl"
          >
            <Badge className="border-beacon/30 bg-beacon/10 text-beacon" dot="#38e5d4">
              Built on CognoDB · openCypher over Bolt
            </Badge>

            <h1 className="mt-6 text-[2.6rem] leading-[1.05] font-semibold tracking-tight sm:text-6xl lg:text-7xl">
              The Suez just closed.
              <span className="block bg-linear-to-r from-beacon via-signal to-beacon bg-clip-text text-transparent">
                What breaks, and what does it cost?
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Loadstar models a global freight network as a graph — ports and terminals as nodes,
              sailings and flights as relationships. Plan a container across it, close a chokepoint,
              and watch the reroute price itself in real time.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/disruptions">
                <Button>Run the disruption simulator</Button>
              </Link>
              <Link to="/route">
                <Button variant="outline">Plan a route</Button>
              </Link>
            </div>
          </motion.div>

          {/* Live counters, straight off the graph. */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="mt-16 grid max-w-3xl grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4"
          >
            {statsPending || !stats ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index}>
                  <Skeleton className="mb-2 h-2.5 w-14" />
                  <Skeleton className="h-7 w-20" />
                </div>
              ))
            ) : (
              <>
                <Stat label="Hubs" value={<CountUp value={stats.hubs} />} />
                <Stat label="Services" value={<CountUp value={stats.legs} />} />
                <Stat
                  label="Cargo in motion"
                  value={<CountUp value={stats.teu} format={(n) => compact(n)} />}
                  hint="TEU booked"
                />
                <Stat
                  label="At risk"
                  value={<CountUp value={stats.at_risk} />}
                  tone={stats.at_risk > 0 ? 'alert' : 'good'}
                  hint={`${stats.active_disruptions} live disruptions`}
                />
              </>
            )}
          </motion.div>
        </div>

        <motion.div
          style={{ opacity: heroOpacity }}
          className="pointer-events-none absolute inset-x-0 bottom-7 flex justify-center"
        >
          <span className="label-caps flex items-center gap-2">
            Scroll
            <motion.span
              animate={{ y: [0, 5, 0] }}
              transition={{ duration: 1.9, repeat: Infinity, ease: 'easeInOut' }}
              className="block h-3.5 w-px bg-faint"
            />
          </span>
        </motion.div>
      </section>

      {/* ------------------------------------------------------- the questions */}
      <section className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8">
        <Reveal>
          <SectionHeading
            eyebrow="What it answers"
            title="Three questions a spreadsheet cannot hold"
            description="Every one of them is a question about connections rather than rows, which is why the data lives in a graph."
          />
        </Reveal>

        <RevealGroup className="mt-10 grid gap-4 md:grid-cols-3">
          {QUESTIONS.map((question) => (
            <RevealItem key={question.title}>
              <Link to={question.to} className="block h-full">
                <Card interactive className="group h-full">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="font-mono text-xs text-beacon">{question.tag}</span>
                    <ArrowIcon />
                  </div>
                  <h3 className="text-lg font-semibold">{question.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted">{question.body}</p>
                  <p className="mt-4 border-t border-rail-line pt-3 text-xs text-faint">
                    {question.mechanism}
                  </p>
                </Card>
              </Link>
            </RevealItem>
          ))}
        </RevealGroup>
      </section>

      {/* --------------------------------------------------- why a graph db */}
      <section className="border-y border-rail-line/70 bg-hull/40">
        <div className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
            <Reveal>
              <SectionHeading
                eyebrow="Why a graph database"
                title="Routing is a traversal, not a join"
                description={
                  <>
                    “Cheapest route with at most four transhipments, avoiding these three ports,
                    where every leg can carry a reefer container” is one <code className="rounded bg-fog/30 px-1 font-mono text-xs">MATCH</code>{' '}
                    in Cypher. In SQL it is a recursive CTE that re-joins the legs table once per
                    hop — and still cannot easily reject a path on a property of the whole path.
                  </>
                }
              />

              <div className="mt-8 space-y-4">
                {GRAPH_ARGUMENTS.map((argument, index) => (
                  <Reveal key={argument.title} delay={index * 0.08}>
                    <div className="flex gap-4">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-beacon" />
                      <div>
                        <p className="text-sm font-medium">{argument.title}</p>
                        <p className="mt-1 text-sm leading-relaxed text-muted">{argument.body}</p>
                      </div>
                    </div>
                  </Reveal>
                ))}
              </div>

              <Link to="/model" className="mt-8 inline-block">
                <Button variant="outline">Read the actual queries</Button>
              </Link>
            </Reveal>

            <Reveal delay={0.15}>
              <div className="surface overflow-hidden p-0">
                <div className="flex items-center gap-2 border-b border-rail-line px-4 py-3">
                  <span className="size-2.5 rounded-full bg-alert/70" />
                  <span className="size-2.5 rounded-full bg-warn/70" />
                  <span className="size-2.5 rounded-full bg-good/70" />
                  <span className="ml-2 font-mono text-xs text-faint">
                    app/cypher/routing.py — SEARCH_ROUTES
                  </span>
                </div>
                <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-relaxed">
                  <code
                    dangerouslySetInnerHTML={{
                      __html: HERO_CYPHER,
                    }}
                  />
                </pre>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------- live alerts */}
      {disruptions && disruptions.length > 0 && (
        <section className="mx-auto max-w-[1400px] px-5 py-24 sm:px-8">
          <Reveal>
            <SectionHeading
              eyebrow="Live now"
              title={`${disruptions.length} disruptions are moving cargo off plan`}
              description="Each one propagates along the network. Open any of them to see which containers, customers and markets sit behind it."
              actions={
                <Link to="/disruptions">
                  <Button variant="outline" size="sm">
                    Open the simulator
                  </Button>
                </Link>
              }
            />
          </Reveal>

          <RevealGroup className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {disruptions.slice(0, 6).map((disruption) => (
              <RevealItem key={disruption.id}>
                <Link to={`/disruptions?id=${disruption.id}`} className="block h-full">
                  <Card interactive className="h-full">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <Badge className="border-alert/30 bg-alert/10 text-alert">
                        Severity {disruption.severity}
                      </Badge>
                      <span className="label-caps">{disruption.type}</span>
                    </div>
                    <h3 className="text-base font-semibold">{disruption.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted">{disruption.headline}</p>
                    <p className="mt-4 text-xs text-faint">
                      {disruption.affected_hubs.length} hub
                      {disruption.affected_hubs.length === 1 ? '' : 's'} affected
                    </p>
                  </Card>
                </Link>
              </RevealItem>
            ))}
          </RevealGroup>
        </section>
      )}

      {/* -------------------------------------------------------------- close */}
      <section className="mx-auto max-w-[1400px] px-5 pb-8 sm:px-8">
        <Reveal>
          <div className="surface grain relative overflow-hidden px-6 py-16 text-center sm:px-12">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(56,229,212,0.12),transparent_60%)]" />
            <div className="relative">
              <h2 className="text-2xl font-semibold sm:text-4xl">
                Close a canal. Watch the network answer.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                {stats
                  ? `${stats.shipments.toLocaleString()} bookings worth ${usd(stats.cargo_value_usd, { compact: true })} are moving across ${stats.hubs} hubs right now.`
                  : 'Every booking in the network is one traversal away from an answer.'}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link to="/disruptions">
                  <Button>Simulate a disruption</Button>
                </Link>
                <Link to="/network">
                  <Button variant="outline">Explore the network</Button>
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}

const QUESTIONS = [
  {
    tag: '01',
    title: 'What is the best way to move this box?',
    body: 'Rank every route up to four legs deep by cost, transit time, emissions or reliability — with capacity, reefer plugs and hazmat clearance enforced along the whole path.',
    mechanism: 'Variable-length traversal with cost accumulated by reduce()',
    to: '/route',
  },
  {
    tag: '02',
    title: 'This hub just went down. What now?',
    body: 'Fan out from a closure to every container standing behind it, then re-plan and price the difference: days added, dollars per TEU, extra emissions.',
    mechanism: 'Blast radius, then the same query with one parameter changed',
    to: '/disruptions',
  },
  {
    tag: '03',
    title: 'Where is the network actually fragile?',
    body: 'Find the hubs that sit on every single viable route between two points. Those are the ones with no alternative, and no amount of rerouting avoids them.',
    mechanism: 'Intersection across the set of all paths',
    to: '/insights',
  },
]

const GRAPH_ARGUMENTS = [
  {
    title: 'The filters apply to the path, not the row',
    body: 'Every leg needs capacity; every port of call needs the right equipment. Those are properties of a whole journey of unknown length, which is exactly what a row-based query struggles to express.',
  },
  {
    title: 'Chokepoints have no relational shape at all',
    body: 'Asking which hubs appear on every route means enumerating all of them first, then intersecting. There is no join that does that gracefully.',
  },
  {
    title: 'Exposure follows relationships you did not plan for',
    body: 'A direct sailing from Nhava Sheva to Rotterdam never calls in Egypt, but it transits Suez. The graph records that, so the closure catches it. A legs table with two endpoint columns cannot.',
  },
]

// Syntax-coloured by hand rather than by pulling in a highlighter for one
// block. The full, un-abridged queries are on /model, served straight from the
// backend so they cannot drift from what actually runs.
const HERO_CYPHER = `<span style="color:#a78bfa">MATCH</span> path = (origin:<span style="color:#38e5d4">Hub</span> {code: <span style="color:#fbbf24">$origin</span>})-[legs:<span style="color:#38bdf8">LEG</span>*1..4]-&gt;(destination:<span style="color:#38e5d4">Hub</span> {code: <span style="color:#fbbf24">$destination</span>})
<span style="color:#a78bfa">WHERE</span> length(path) &lt;= <span style="color:#fbbf24">$max_hops</span>
  <span style="color:#a78bfa">AND</span> none(hub <span style="color:#a78bfa">IN</span> nodes(path) <span style="color:#a78bfa">WHERE</span> hub.code <span style="color:#a78bfa">IN</span> <span style="color:#fbbf24">$blocked_hubs</span>)
  <span style="color:#a78bfa">AND</span> none(leg <span style="color:#a78bfa">IN</span> legs <span style="color:#a78bfa">WHERE</span> any(w <span style="color:#a78bfa">IN</span> leg.via <span style="color:#a78bfa">WHERE</span> w <span style="color:#a78bfa">IN</span> <span style="color:#fbbf24">$blocked_hubs</span>))
  <span style="color:#a78bfa">AND</span> all(leg <span style="color:#a78bfa">IN</span> legs <span style="color:#a78bfa">WHERE</span> leg.capacity_teu &gt;= <span style="color:#fbbf24">$teu</span>)
<span style="color:#a78bfa">WITH</span> path, legs,
     reduce(t = <span style="color:#43d787">0.0</span>, leg <span style="color:#a78bfa">IN</span> legs | t + leg.cost_usd_per_teu) <span style="color:#a78bfa">AS</span> cost,
     reduce(t = <span style="color:#43d787">0.0</span>, leg <span style="color:#a78bfa">IN</span> legs | t + leg.transit_hours)    <span style="color:#a78bfa">AS</span> hours,
     reduce(r = <span style="color:#43d787">1.0</span>, leg <span style="color:#a78bfa">IN</span> legs | r * leg.reliability)     <span style="color:#a78bfa">AS</span> reliability
<span style="color:#a78bfa">RETURN</span> [hub <span style="color:#a78bfa">IN</span> nodes(path) | hub.code] <span style="color:#a78bfa">AS</span> route, cost, hours, reliability
<span style="color:#a78bfa">ORDER BY</span> cost * <span style="color:#fbbf24">$weight_cost</span> + hours * <span style="color:#fbbf24">$weight_time</span>
<span style="color:#a78bfa">LIMIT</span> <span style="color:#fbbf24">$limit</span>`

function ArrowIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="size-4 text-faint transition-all duration-300 group-hover:translate-x-0.5 group-hover:text-beacon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
