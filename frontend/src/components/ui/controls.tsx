import { useId, useMemo, useState, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import type { HubSummary } from '../../lib/types'

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('block', className)}>
      <span className="label-caps mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-faint">{hint}</span>}
    </label>
  )
}

const CONTROL_BASE =
  'w-full rounded-lg border border-fog bg-hull/70 px-3 py-2.5 text-sm text-ink transition-colors placeholder:text-faint hover:border-fog focus:border-beacon/60 focus:outline-none'

export function TextInput({
  value,
  onChange,
  placeholder,
  className,
  type = 'text',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  type?: 'text' | 'search'
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={cn(CONTROL_BASE, className)}
    />
  )
}

export function NumberInput({
  value,
  onChange,
  min = 1,
  max = 500,
  className,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  className?: string
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      onChange={(event) => {
        const parsed = Number(event.target.value)
        if (Number.isNaN(parsed)) return
        onChange(Math.min(max, Math.max(min, parsed)))
      }}
      className={cn(CONTROL_BASE, 'tabular', className)}
    />
  )
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  className?: string
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className={cn(CONTROL_BASE, 'cursor-pointer appearance-none pr-8', className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='%2397a2c4' stroke-width='1.5'%3E%3Cpath d='m3 4.5 3 3 3-3'/%3E%3C/svg%3E\")",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 0.7rem center',
        backgroundSize: '0.85rem',
      }}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value} className="bg-deck text-ink">
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string; hint?: string }[]
  className?: string
}) {
  return (
    <div className={cn('flex rounded-lg border border-fog bg-hull/70 p-1', className)}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors duration-200',
              active ? 'bg-beacon text-abyss' : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  hint?: string
}) {
  const id = useId()
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          'mt-0.5 h-5 w-9 shrink-0 rounded-full border transition-colors duration-200',
          checked ? 'border-beacon/50 bg-beacon/80' : 'border-fog bg-fog/30',
        )}
      >
        <span
          className={cn(
            'block size-3.5 rounded-full bg-abyss transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]',
            checked ? 'translate-x-4.5' : 'translate-x-0.5',
          )}
        />
      </button>
      <label htmlFor={id} className="cursor-pointer select-none">
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </label>
    </div>
  )
}

export function CheckboxGroup<T extends string>({
  values,
  onChange,
  options,
}: {
  values: T[]
  onChange: (values: T[]) => void
  options: { value: T; label: string; color?: string }[]
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = values.includes(option.value)
        return (
          <button
            key={option.value}
            type="button"
            onClick={() =>
              onChange(
                active ? values.filter((item) => item !== option.value) : [...values, option.value],
              )
            }
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-200',
              active
                ? 'border-transparent text-abyss'
                : 'border-fog text-muted hover:border-faint hover:text-ink',
            )}
            style={active && option.color ? { background: option.color } : undefined}
          >
            {option.color && (
              <span
                className="size-1.5 rounded-full"
                style={{ background: active ? 'rgba(5,7,15,0.65)' : option.color }}
              />
            )}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Hub picker with type-ahead.
 *
 * A plain <select> of 85 ports is unusable — nobody scrolls to find Nhava
 * Sheva. This filters on code, name, city and country as you type, and shows
 * the country so two similarly-named ports stay distinguishable.
 */
export function HubPicker({
  value,
  onChange,
  hubs,
  placeholder = 'Search a port, airport or terminal',
  exclude,
}: {
  value: string
  onChange: (code: string) => void
  hubs: HubSummary[]
  placeholder?: string
  exclude?: string
}) {
  const [term, setTerm] = useState('')
  const [open, setOpen] = useState(false)

  const selected = hubs.find((hub) => hub.code === value)

  const matches = useMemo(() => {
    const needle = term.trim().toLowerCase()
    const pool = hubs.filter((hub) => hub.code !== exclude)
    if (!needle) return pool.slice(0, 8)
    return pool
      .filter((hub) =>
        [hub.code, hub.name, hub.city, hub.country].some((field) =>
          field.toLowerCase().includes(needle),
        ),
      )
      .slice(0, 8)
  }, [term, hubs, exclude])

  return (
    <div className="relative">
      <input
        type="text"
        value={open ? term : selected ? `${selected.code} · ${selected.name}` : term}
        placeholder={placeholder}
        onFocus={() => {
          setOpen(true)
          setTerm('')
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onChange={(event) => setTerm(event.target.value)}
        className={cn(CONTROL_BASE, 'pr-8')}
      />
      {selected && !open && (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-faint">
          {selected.country}
        </span>
      )}

      {open && (
        <div className="absolute z-30 mt-1.5 max-h-72 w-full overflow-y-auto rounded-lg border border-fog bg-deck shadow-2xl shadow-abyss/60">
          {matches.length === 0 ? (
            <p className="px-3 py-4 text-center text-xs text-faint">
              No hub matches “{term}”.
            </p>
          ) : (
            matches.map((hub) => (
              <button
                key={hub.code}
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault()
                  onChange(hub.code)
                  setOpen(false)
                  setTerm('')
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-fog/30"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm">{hub.name}</span>
                  <span className="block truncate text-xs text-faint">
                    {hub.city}, {hub.country}
                  </span>
                </span>
                <span className="font-mono text-xs text-beacon">{hub.code}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
