import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Icon'
import { checkHealth, initialHealth } from '../health'
import type { ServiceStatus } from '../health'

const statusLabel: Record<ServiceStatus, string> = {
  checking: 'Checking', healthy: 'Operational', unavailable: 'Unavailable', unknown: 'Unverified',
}

function ServiceCard({ title, description, status, icon, endpoint }: {
  title: string
  description: string
  status: ServiceStatus
  icon: 'server' | 'database'
  endpoint: string
}) {
  return (
    <article className="panel service-card">
      <div className="service-top">
        <span className="icon-tile"><Icon name={icon} /></span>
        <span className="status-badge" data-status={status}>{statusLabel[status]}</span>
      </div>
      <h2>{title}</h2>
      <p>{description}</p>
      <p className="service-endpoint">GET {endpoint}</p>
    </article>
  )
}

export function HealthPage() {
  const [health, setHealth] = useState(initialHealth)
  const [refreshing, setRefreshing] = useState(true)
  const pending = useRef<AbortController | null>(null)
  const refresh = useCallback(async () => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setRefreshing(true)
    const result = await checkHealth(controller.signal)
    if (!controller.signal.aborted) {
      setHealth(result)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return () => pending.current?.abort()
  }, [refresh])

  const healthy = health.api === 'healthy' && health.database === 'healthy'
  const summary = refreshing && !health.checkedAt
    ? { title: 'Checking services', detail: 'Contacting the API and checking database readiness.' }
    : healthy
      ? { title: 'All services operational', detail: 'The API can reach PostgreSQL with pgvector.' }
      : health.api !== 'healthy'
        ? { title: 'API liveness check failed', detail: 'Check that the backend is running and the proxy points to its port.' }
        : { title: 'Database readiness check failed', detail: 'Check that PostgreSQL is running and the backend can connect.' }

  return (
    <div className="page">
      <header className="page-heading">
        <div><h1>System health</h1><p>Check the local API and database connections.</p></div>
        <button type="button" className="button button-secondary" onClick={() => void refresh()} disabled={refreshing}>
          <Icon name="refresh" className="size-4" /> {refreshing ? 'Checking…' : 'Refresh status'}
        </button>
      </header>
      <section className="health-summary" data-healthy={healthy} aria-label="Health summary" aria-live="polite">
        <span className="icon-tile"><Icon name="activity" /></span>
        <div><p><strong>{summary.title}</strong></p><p>{summary.detail}</p></div>
      </section>
      <div className="service-grid" aria-busy={refreshing}>
        <ServiceCard title="Backend API" description="FastAPI process liveness." icon="server"
          endpoint="/api/v1/health/live" status={health.api} />
        <ServiceCard title="PostgreSQL" description="Database and pgvector readiness." icon="database"
          endpoint="/api/v1/health/ready" status={health.database} />
      </div>
      {health.checkedAt && (
        <p className="last-checked">Last checked <time dateTime={health.checkedAt.toISOString()}>{health.checkedAt.toLocaleTimeString()}</time></p>
      )}
    </div>
  )
}
