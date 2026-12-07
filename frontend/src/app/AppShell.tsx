import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Icon } from '../components/Icon'
import { publicNavigation, routes } from './routes'

export function AppShell() {
  const location = useLocation()
  const main = useRef<HTMLElement>(null)
  const previousPath = useRef(location.pathname)
  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null)
  const menuOpen = openMenuPath === location.key

  useEffect(() => {
    if (previousPath.current !== location.pathname) {
      main.current?.focus()
      window.scrollTo(0, 0)
      previousPath.current = location.pathname
    }
  }, [location.pathname])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <div className="sidebar-header">
          <Link className="brand" to={routes.home}>
            <span className="brand-mark"><Icon name="anchor" /></span>
            <span>AnchorKB</span>
          </Link>
          <button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="primary-navigation"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setOpenMenuPath(menuOpen ? null : location.key)}>
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
        </div>
        <nav id="primary-navigation" aria-label="Main navigation" className="primary-nav" data-open={menuOpen}>
          {publicNavigation.map(({ to, label }) => (
            <NavLink key={to} to={to} end className="nav-link" onClick={() => setOpenMenuPath(null)}>
              <Icon name={to === routes.home ? 'grid' : 'activity'} className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main id="main-content" className="app-main" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
