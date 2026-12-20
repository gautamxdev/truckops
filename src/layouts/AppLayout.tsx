import { useEffect, useId, useRef, useState } from 'react'
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Truck,
  Users,
  MapPinned,
  Wallet,
  ChevronLeft,
  Menu,
  X,
} from 'lucide-react'
import { currentMonthLabel } from '../utils/dates'

const nav = [
  { to: '/app', end: true, label: 'Dashboard', icon: LayoutDashboard },
  { to: '/app/trucks', end: false, label: 'Trucks', icon: Truck },
  { to: '/app/drivers', end: false, label: 'Drivers', icon: Users },
  { to: '/app/trips', end: false, label: 'Trips', icon: MapPinned },
  { to: '/app/finances', end: false, label: 'Finances', icon: Wallet },
]

const PAGE_TITLES: Record<string, string> = {
  '/app': 'Dashboard',
  '/app/trucks': 'Trucks',
  '/app/drivers': 'Drivers',
  '/app/trips': 'Trips',
  '/app/finances': 'Finances',
}

/** Page title for a pathname. Routes match case-insensitively and with a trailing slash,
    so /app/Trucks/ is still titled Trucks rather than the generic App. */
function pageTitle(pathname: string): string {
  const path = (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname).toLowerCase()
  return PAGE_TITLES[path] ?? 'App'
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  const nodes = root.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )
  return Array.from(nodes).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true',
  )
}

export default function AppLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const location = useLocation()
  const drawerId = useId()
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const drawerPanelRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const mainRef = useRef<HTMLElement>(null)

  // Close the drawer when the route changes (link tap, back/forward) during render,
  // instead of in an effect that paints the open drawer for one extra frame.
  const [drawerPath, setDrawerPath] = useState(location.pathname)
  if (drawerPath !== location.pathname) {
    setDrawerPath(location.pathname)
    setMobileNavOpen(false)
  }

  useEffect(() => {
    const page = pageTitle(location.pathname)
    document.title = `${page} · TruckOps`
    mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    // The landing page scrolls the window. On phones and shorter laptops the app shell is
    // taller than the viewport, so opening the app from a scrolled landing page kept that
    // window offset and hid the app header above the screen. Start each app page at the top.
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [location.pathname])

  // Drawer is lg:hidden — if it stays open past the breakpoint, body scroll lock
  // and the focus trap keep running against an invisible panel.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const onChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) setMobileNavOpen(false)
    }
    onChange(mq)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!mobileNavOpen) return

    const panel = drawerPanelRef.current
    const previouslyFocused = document.activeElement as HTMLElement | null
    // Captured now so the cleanup focuses the same button even if the ref changes later.
    const menuButton = menuButtonRef.current

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus()
    }, 0)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMobileNavOpen(false)
        return
      }
      if (e.key !== 'Tab' || !panel) return

      const focusable = getFocusable(panel)
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement as HTMLElement | null

      if (e.shiftKey) {
        if (active === first || !panel.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !panel.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus()
      } else {
        menuButton?.focus()
      }
    }
  }, [mobileNavOpen])

  const renderSidebar = (opts: { mobile: boolean }) => (
    <>
      <div className="h-16 px-4 flex items-center justify-between gap-2.5 border-b border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center shrink-0">
            <Truck className="h-4 w-4 text-slate-950" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm leading-none">TruckOps</div>
            <div className="text-[10px] text-slate-500 mt-0.5 uppercase tracking-wider">
              Fleet desk
            </div>
          </div>
        </div>
        {opts.mobile ? (
          <button
            ref={closeButtonRef}
            type="button"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <nav className="flex-1 p-3 space-y-0.5" aria-label="App">
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            // Tapping the page you are already on does not change the route, so close explicitly.
            onClick={opts.mobile ? () => setMobileNavOpen(false) : undefined}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 ${
                isActive
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
              }`
            }
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="p-3 border-t border-slate-800">
        <Link
          to="/"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-500 hover:text-slate-300 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to marketing site
        </Link>
      </div>
    </>
  )

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Keyboard users skip the sidebar's five links and land on the page content. */}
      <a
        href="#app-main"
        onClick={(e) => {
          e.preventDefault()
          mainRef.current?.focus()
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-amber-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-950 focus:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
      >
        Skip to main content
      </a>
      <aside className="hidden lg:flex w-60 shrink-0 bg-slate-900 text-slate-100 flex-col border-r border-slate-800">
        {renderSidebar({ mobile: false })}
      </aside>

      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          id={drawerId}
        >
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/60"
            aria-label="Close navigation overlay"
            tabIndex={-1}
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            ref={drawerPanelRef}
            className="absolute inset-y-0 left-0 w-[min(16.5rem,85vw)] bg-slate-900 text-slate-100 flex flex-col shadow-xl border-r border-slate-800"
          >
            {renderSidebar({ mobile: true })}
          </aside>
        </div>
      ) : null}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
              aria-label="Open navigation"
              aria-expanded={mobileNavOpen}
              aria-controls={drawerId}
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 truncate">Demo fleet · Western & South India</p>
              <p className="text-sm font-semibold text-slate-800 truncate">Alva Logistics Pvt Ltd</p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">{currentMonthLabel()}</span>
            <div className="h-8 w-8 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center text-xs font-bold">
              GA
            </div>
          </div>
        </header>
        <main
          ref={mainRef}
          id="app-main"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 overflow-auto focus:outline-none"
        >
          {/* Pages read their filters from the query string once, on mount. Keying by the full
              URL remounts the page when only ?status= / ?q= change (sidebar link to the same
              page, back/forward between filtered views), so stale filters never linger. */}
          <Outlet key={`${location.pathname}${location.search}`} />
        </main>
      </div>
    </div>
  )
}
