import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { routes } from '../app/routes'

export function Overview() {
  return (
    <div className="page">
      <section className="hero" aria-labelledby="overview-heading">
        <div className="hero-content">
          <h1 id="overview-heading">A workspace for enterprise knowledge</h1>
          <p>AnchorKB brings teams, access controls, and knowledge bases together. Each workspace gives a team its own place to organize what it knows.</p>
          <Link className="button button-primary" to={routes.health}>
            View system health <Icon name="arrow" className="size-4" />
          </Link>
        </div>
        <div className="hero-panel">
          <h2>How knowledge is organized</h2>
          <ul className="structure-list">
            <li><span className="icon-tile"><Icon name="layers" /></span><div><strong>Workspaces</strong><p>Define team boundaries.</p></div></li>
            <li><span className="icon-tile"><Icon name="shield" /></span><div><strong>Memberships</strong><p>Control access by role.</p></div></li>
            <li><span className="icon-tile"><Icon name="book" /></span><div><strong>Knowledge bases</strong><p>Organize information by topic.</p></div></li>
          </ul>
        </div>
      </section>

      <section className="availability" aria-labelledby="availability-heading">
        <h2 id="availability-heading">What’s available</h2>
        <dl className="availability-list">
          <div><dt>Available here</dt><dd>Create an account, manage your session, and check live system health.</dd></div>
          <div><dt>Implemented in the API</dt><dd>Workspace administration and knowledge-base management.</dd></div>
          <div><dt>Planned</dt><dd>Document ingestion, hybrid search, and answers with citations.</dd></div>
        </dl>
      </section>
    </div>
  )
}

export function NotFound() {
  return (
    <div className="page">
      <section className="panel missing-page">
        <h1>Page not found</h1>
        <p>Check the address or return to the AnchorKB overview.</p>
        <Link className="button button-primary" to={routes.home}>Back to overview</Link>
      </section>
    </div>
  )
}
