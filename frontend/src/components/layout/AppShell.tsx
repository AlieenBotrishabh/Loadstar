import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '../../lib/cn'
import { ConnectionStatus } from '../system/ConnectionStatus'
import { ErrorBoundary } from '../system/ErrorBoundary'
import { SmoothScroll } from '../system/SmoothScroll'

const NAV = [
  { to: '/network', label: 'Network' },
  { to: '/route', label: 'Route planner' },
  { to: '/disruptions', label: 'Disruptions' },
  { to: '/shipments', label: 'Shipments' },
  { to: '/insights', label: 'Insights' },
  { to: '/model', label: 'Data model' },
]

export function AppShell() {
  const { pathname } = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => setMenuOpen(false), [pathname])

  const isLanding = pathname === '/'

  return (
    <div className="relative min-h-screen">
      <SmoothScroll />

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-beacon focus:px-4 focus:py-2 focus:text-sm focus:text-abyss"
      >
        Skip to content
      </a>

      <header
        className={cn(
          'fixed inset-x-0 top-0 z-50 transition-all duration-500',
          scrolled || !isLanding
            ? 'border-b border-rail-line/70 bg-abyss/80 backdrop-blur-xl'
            : 'border-b border-transparent',
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-5 sm:px-8">
          <Link to="/" className="group flex shrink-0 items-center gap-2.5">
            <LoadstarMark />
            <span className="font-display text-[15px] font-semibold tracking-tight">
              Loadstar
            </span>
          </Link>

          <nav className="hidden flex-1 items-center gap-1 lg:flex">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'relative rounded-lg px-3 py-2 text-sm transition-colors duration-200',
                    isActive ? 'text-ink' : 'text-muted hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {item.label}
                    {isActive && (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-x-2 -bottom-px h-px bg-beacon"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            <ConnectionStatus />
            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="grid size-9 place-items-center rounded-lg border border-fog text-muted transition-colors hover:text-ink lg:hidden"
            >
              <MenuIcon open={menuOpen} />
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-rail-line bg-abyss/95 backdrop-blur-xl lg:hidden"
            >
              <div className="flex flex-col p-3">
                {NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        'rounded-lg px-3 py-3 text-sm transition-colors',
                        isActive ? 'bg-fog/25 text-ink' : 'text-muted',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main" className={cn(isLanding ? '' : 'pt-16')}>
        <ErrorBoundary resetKey={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <Footer />
    </div>
  )
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-rail-line/70">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5">
          <LoadstarMark />
          <div>
            <p className="text-sm font-medium">Loadstar</p>
            <p className="text-xs text-faint">
              Disruption-aware freight routing on a graph database
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-faint">
          <span>
            Built on <span className="text-muted">CognoDB</span> · openCypher over Bolt
          </span>
          <Link to="/model" className="transition-colors hover:text-beacon">
            See the queries
          </Link>
          <a
            href="/docs"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-beacon"
          >
            API docs
          </a>
        </div>
      </div>
    </footer>
  )
}

function LoadstarMark() {
  return (
    <span className="relative grid size-8 shrink-0 place-items-center">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <defs>
          <linearGradient id="loadstar-mark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#38e5d4" />
            <stop offset="100%" stopColor="#6d8cff" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="13" fill="none" stroke="url(#loadstar-mark)" strokeWidth="1.4" />
        <path
          d="M16 3c4.4 4 6.6 8.2 6.6 13S20.4 25 16 29c-4.4-4-6.6-8.2-6.6-13S11.6 7 16 3Z"
          fill="none"
          stroke="url(#loadstar-mark)"
          strokeWidth="1.1"
          opacity="0.55"
        />
        <path d="M3.4 16h25.2" stroke="url(#loadstar-mark)" strokeWidth="1.1" opacity="0.55" />
        <circle cx="16" cy="16" r="2.6" fill="#38e5d4" />
      </svg>
    </span>
  )
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6">
      {open ? (
        <path d="m5 5 10 10M15 5 5 15" strokeLinecap="round" />
      ) : (
        <path d="M3.5 6.5h13M3.5 13.5h13" strokeLinecap="round" />
      )}
    </svg>
  )
}
