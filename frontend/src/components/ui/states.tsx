/**
 * Loading, empty and error states.
 *
 * These are treated as first-class screens rather than afterthoughts. A
 * skeleton is shaped like the card it replaces so the layout does not jump when
 * data lands; an empty state says which constraint is binding and offers the
 * fix; an error state distinguishes "the database is unreachable, try again"
 * from "that hub does not exist, retrying will not help".
 */

import type { CSSProperties, ReactNode } from 'react'
import { motion } from 'motion/react'
import { ApiError } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Button } from './primitives'

/* --- loading ------------------------------------------------------------ */

export function Skeleton({
  className,
  style,
}: {
  className?: string
  style?: CSSProperties
}) {
  return (
    <div
      style={style}
      className={cn(
        'animate-pulse rounded-md bg-linear-to-r from-fog/25 via-fog/45 to-fog/25 bg-[length:200%_100%]',
        className,
      )}
    />
  )
}

const SKELETON_WIDTHS = ['92%', '76%', '84%', '61%']

/** Placeholder shaped like the route/hub cards it stands in for. */
export function SkeletonCards({ count = 3, lines = 3 }: { count?: number; lines?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="surface p-5">
          <div className="mb-4 flex items-center justify-between gap-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="space-y-2.5">
            {Array.from({ length: lines }).map((__, line) => (
              // Ragged widths read as text waiting to arrive; a stack of
              // identical full-width bars reads as a rendering bug.
              <Skeleton key={line} className="h-3" style={{ width: SKELETON_WIDTHS[line % 4] }} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="surface p-5">
          <Skeleton className="mb-3 h-2.5 w-16" />
          <Skeleton className="h-7 w-24" />
        </div>
      ))}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent',
        className,
      )}
      role="status"
      aria-label="Loading"
    />
  )
}

/* --- empty -------------------------------------------------------------- */

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className={cn(
        'surface-quiet flex flex-col items-center justify-center px-6 py-14 text-center',
        className,
      )}
    >
      <div className="mb-4 grid size-12 place-items-center rounded-full border border-fog bg-fog/20 text-muted">
        {icon ?? <CompassIcon />}
      </div>
      <h3 className="text-base font-semibold">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  )
}

/* --- errors ------------------------------------------------------------- */

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error: unknown
  onRetry?: () => void
  className?: string
}) {
  const apiError = error instanceof ApiError ? error : null
  const isDatabase = apiError?.isDatabaseProblem ?? false
  const isNetwork = apiError?.code === 'network_error'
  const retryable = apiError?.retryable ?? true

  const title = isDatabase
    ? apiError?.code === 'database_not_configured'
      ? 'The database is not configured'
      : 'Cannot reach the graph database'
    : isNetwork
      ? 'Cannot reach the API'
      : 'Something went wrong'

  const message =
    apiError?.message ??
    (error instanceof Error ? error.message : 'An unexpected error occurred.')

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className={cn(
        'flex flex-col items-center justify-center rounded-card border border-alert/25 bg-alert/[0.06] px-6 py-14 text-center',
        className,
      )}
    >
      <div className="mb-4 grid size-12 place-items-center rounded-full border border-alert/30 bg-alert/10 text-alert">
        <WarningIcon />
      </div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">{message}</p>

      {isDatabase && apiError?.code === 'database_not_configured' && (
        <p className="mt-3 max-w-lg text-xs leading-relaxed text-faint">
          Copy <code className="rounded bg-fog/30 px-1 font-mono">backend/.env.example</code> to{' '}
          <code className="rounded bg-fog/30 px-1 font-mono">backend/.env</code>, paste in your
          CognoDB URI and password, then restart the API.
        </p>
      )}

      {retryable && onRetry && (
        <Button variant="outline" className="mt-5" onClick={onRetry}>
          Try again
        </Button>
      )}
    </motion.div>
  )
}

/**
 * A banner rather than a full screen, for when the database is down but the
 * page still has something to show (cached data, static content).
 */
export function OfflineBanner({ detail, onRetry }: { detail?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-warn/30 bg-warn/[0.07] px-4 py-3 text-sm">
      <span className="text-warn">
        <WarningIcon className="size-4" />
      </span>
      <span className="flex-1 text-muted">
        {detail ?? 'The graph database is unreachable. Showing the last data received.'}
      </span>
      {onRetry && (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  )
}

/* --- icons -------------------------------------------------------------- */

function CompassIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn('size-5', className)} aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="m15 9-2.2 4.8L8 16l2.2-4.8L15 9Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function WarningIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn('size-5', className)} aria-hidden>
      <path
        d="M12 8.5v4.2M12 16.2h.01M10.3 4.2 3.4 16.5A2 2 0 0 0 5.1 19.5h13.8a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
