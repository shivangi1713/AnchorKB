import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { Icon } from '../components/Icon'
import { publicNavigation, routes } from './routes'
import { useAuth } from './AuthProvider'

export function AppShell() {
  const location = useLocation()
  const { session, state } = useAuth()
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
          {state.kind === 'signed-out' && (
            <>
              <NavLink className="nav-link" to={routes.login} onClick={() => setOpenMenuPath(null)}>Sign in</NavLink>
              <NavLink className="nav-link" to={routes.register} onClick={() => setOpenMenuPath(null)}>Create account</NavLink>
            </>
          )}
          {state.kind === 'authenticated' && (
            <>
              <NavLink className="nav-link" to={routes.workspaces} onClick={() => setOpenMenuPath(null)}>Workspaces</NavLink>
              <NavLink className="nav-link" to={routes.account} onClick={() => setOpenMenuPath(null)}>Account</NavLink>
              <button className="nav-link" type="button" onClick={() => { setOpenMenuPath(null); void session?.logout() }}>Sign out</button>
            </>
          )}
          {state.kind === 'restore-error' && (
            <NavLink className="nav-link" to={routes.login} onClick={() => setOpenMenuPath(null)}>Check session</NavLink>
          )}
          {state.kind === 'signing-in' && (
            <button className="nav-link" type="button" onClick={() => { setOpenMenuPath(null); void session?.logout() }}>
              Cancel sign-in
            </button>
          )}
          {state.kind === 'logout-error' && (
            <NavLink className="nav-link" to={routes.account} onClick={() => setOpenMenuPath(null)}>Finish sign-out</NavLink>
          )}
        </nav>
      </aside>
      <main id="main-content" className="app-main" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
