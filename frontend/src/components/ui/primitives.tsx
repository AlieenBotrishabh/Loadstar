import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '../../lib/cn'

/* --- surfaces ----------------------------------------------------------- */

export function Card({
  children,
  className,
  interactive = false,
  onClick,
}: {
  children: ReactNode
  className?: string
  interactive?: boolean
  onClick?: () => void
}) {
  const Element = interactive ? 'button' : 'div'
  return (
    <Element
      onClick={onClick}
      className={cn(
        'surface p-5 text-left transition-all duration-300',
        interactive &&
          'w-full cursor-pointer hover:border-beacon/40 hover:shadow-[0_0_0_1px_rgba(56,229,212,0.12),0_18px_50px_-24px_rgba(56,229,212,0.5)] focus-visible:border-beacon/50',
        className,
      )}
    >
      {children}
    </Element>
  )
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('surface-quiet p-5', className)}>{children}</div>
}

/* --- typography --------------------------------------------------------- */

export function SectionHeading({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: string
  title: string
  description?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="max-w-2xl">
        {eyebrow && <p className="label-caps mb-2 text-beacon">{eyebrow}</p>}
        <h2 className="text-2xl font-semibold sm:text-3xl">{title}</h2>
        {description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

/* --- badges ------------------------------------------------------------- */

export function Badge({
  children,
  className,
  dot,
}: {
  children: ReactNode
  className?: string
  dot?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        className ?? 'border-fog bg-fog/20 text-muted',
      )}
    >
      {dot && <span className="size-1.5 rounded-full" style={{ background: dot }} />}
      {children}
    </span>
  )
}

/* --- buttons ------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'ghost' | 'outline' | 'danger'

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-beacon text-abyss font-semibold hover:bg-beacon/85 disabled:bg-beacon/40 disabled:text-abyss/60',
  outline: 'border border-fog text-ink hover:border-beacon/50 hover:bg-beacon/5',
  ghost: 'text-muted hover:text-ink hover:bg-fog/25',
  danger: 'border border-alert/40 text-alert hover:bg-alert/10',
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  type = 'button',
  disabled,
  className,
  size = 'md',
}: {
  children: ReactNode
  onClick?: () => void
  variant?: ButtonVariant
  type?: 'button' | 'submit'
  disabled?: boolean
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-60',
        size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
        BUTTON_VARIANTS[variant],
        className,
      )}
    >
      {children}
    </button>
  )
}

/* --- data display ------------------------------------------------------- */

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
  className,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'default' | 'good' | 'warn' | 'alert' | 'beacon'
  className?: string
}) {
  const toneClass = {
    default: 'text-ink',
    good: 'text-good',
    warn: 'text-warn',
    alert: 'text-alert',
    beacon: 'text-beacon',
  }[tone]

  return (
    <div className={cn('min-w-0', className)}>
      <p className="label-caps">{label}</p>
      <p className={cn('tabular mt-1.5 text-2xl font-semibold tracking-tight', toneClass)}>{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-faint">{hint}</p>}
    </div>
  )
}

/** A labelled value pair for dense detail panels. */
export function DataRow({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-2', className)}>
      <span className="text-xs text-faint">{label}</span>
      <span className="tabular text-right text-sm font-medium">{children}</span>
    </div>
  )
}

/** Horizontal proportion bar — used for exposure rollups and mode splits. */
export function MeterBar({
  value,
  max,
  color = 'var(--color-beacon)',
  className,
}: {
  value: number
  max: number
  color?: string
  className?: string
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-fog/40', className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  )
}

/** The mode dot used beside legs, so a colour always carries the same meaning. */
export function ModeDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      className={cn('inline-block size-2 shrink-0 rounded-full', className)}
      style={{ background: color, boxShadow: `0 0 10px ${color}88` }}
    />
  )
}
