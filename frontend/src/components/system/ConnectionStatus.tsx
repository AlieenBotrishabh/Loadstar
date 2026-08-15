import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useHealth } from '../../lib/queries'
import { Spinner } from '../ui/states'

/**
 * The connection indicator in the header, and the cold-start message.
 *
 * The hosted demo runs on a free tier that sleeps. A first request after idle
 * takes the better part of a minute, and a spinner with no explanation looks
 * like a broken app. So: after three seconds of an unresolved health check,
 * say plainly that the server is waking up. It is the honest thing to show and
 * it stops people giving up at second ten.
 */
export function ConnectionStatus() {
  const { data, isPending, isError, refetch } = useHealth({ interval: 60_000 })
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (!isPending) {
      setSlow(false)
      return
    }
    const timer = window.setTimeout(() => setSlow(true), 3000)
    return () => window.clearTimeout(timer)
  }, [isPending])

  const status = isError ? 'unreachable' : (data?.database.status ?? 'pending')

  const tone =
    status === 'connected'
      ? { dot: 'bg-good', label: 'Graph connected', text: 'text-muted' }
      : status === 'pending'
        ? { dot: 'bg-warn animate-pulse', label: 'Connecting', text: 'text-muted' }
        : status === 'not_configured'
          ? { dot: 'bg-warn', label: 'Not configured', text: 'text-warn' }
          : { dot: 'bg-alert', label: 'Graph unreachable', text: 'text-alert' }

  return (
    <>
      <button
        type="button"
        onClick={() => refetch()}
        title={data?.database.detail ?? data?.database.uri_host ?? undefined}
        className={`hidden items-center gap-2 rounded-full border border-fog/70 px-3 py-1.5 text-xs transition-colors hover:border-faint md:inline-flex ${tone.text}`}
      >
        <span className={`size-1.5 rounded-full ${tone.dot}`} />
        {tone.label}
        {status === 'connected' && data?.database.latency_ms !== undefined && (
          <span className="tabular text-faint">{Math.round(data.database.latency_ms)}ms</span>
        )}
      </button>

      <AnimatePresence>
        {slow && isPending && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed inset-x-0 top-16 z-40 mx-auto w-fit rounded-full border border-fog bg-deck/95 px-4 py-2 text-xs text-muted shadow-2xl backdrop-blur"
          >
            <span className="inline-flex items-center gap-2">
              <Spinner className="size-3 text-beacon" />
              Waking the demo server — free tier, this takes up to a minute on first load.
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
