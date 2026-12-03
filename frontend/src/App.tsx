import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { checkHealth, initialHealth } from './health'
import type { ServiceStatus } from './health'

type IconName = 'anchor' | 'activity' | 'server' | 'database' | 'refresh' | 'check' | 'info'

const paths: Record<IconName, ReactNode> = {
  anchor: <><circle cx="12" cy="5" r="2" /><path d="M12 7v14M8 12h8M4 13v2a8 8 0 0 0 16 0v-2M2 15l2-2 2 2m12 0 2-2 2 2" /></>,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  server: <><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  refresh: <><path d="M20 10a8 8 0 0 0-14-4L3 9m0 0h5M3 9V4m1 10a8 8 0 0 0 14 4l3-3m0 0h-5m5 0v5" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
}

function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {paths[name]}
    </svg>
  )
}

const statusStyle: Record<ServiceStatus, string> = {
  checking: 'bg-slate-100 text-slate-700',
  healthy: 'bg-emerald-50 text-emerald-800',
  unavailable: 'bg-red-50 text-red-800',
  unknown: 'bg-amber-50 text-amber-900',
}
const statusLabel: Record<ServiceStatus, string> = {
  checking: 'Checking', healthy: 'Operational', unavailable: 'Unavailable', unknown: 'Unverified',
}

function ServiceCard({ title, description, status, icon, endpoint }: {
  title: string; description: string; status: ServiceStatus; icon: IconName; endpoint: string
}) {
  return (
    <article className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-3 px-6 pt-6">
        <span className="grid size-10 place-items-center rounded-lg bg-blue-50 text-blue-700">
          <Icon name={icon} />
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusStyle[status]}`}>
          <span className="size-1.5 rounded-full bg-current" />
          {statusLabel[status]}
        </span>
      </div>
      <div className="flex-1 px-6 pt-5 pb-6">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
      </div>
      <p className="border-t border-slate-100 px-6 py-3 font-mono text-xs text-slate-600">
        GET {endpoint}
      </p>
    </article>
  )
}

export default function App() {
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
    ? { title: 'Checking services', detail: 'Contacting FastAPI and testing database readiness.' }
    : healthy
      ? { title: 'All services operational', detail: 'The API is responding and can reach PostgreSQL with pgvector.' }
      : health.api !== 'healthy'
        ? { title: 'FastAPI liveness check failed', detail: 'Check that the backend is running and the Vite proxy points to its port.' }
        : { title: 'Database readiness check failed', detail: 'Check that PostgreSQL is healthy and the backend can connect.' }

  return (
    <div className="min-h-screen bg-slate-50 text-[#172033] md:grid md:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="border-b border-slate-200 bg-white px-5 py-4 md:min-h-screen md:border-r md:border-b-0 md:px-5 md:py-7">
        <div className="flex flex-wrap items-center justify-between gap-4 md:block">
          <a href="/" className="inline-flex items-center gap-3 rounded font-semibold tracking-tight">
            <span className="grid size-9 place-items-center rounded-lg bg-[#1d4ed8] text-white"><Icon name="anchor" /></span>
            <span>AnchorKB</span>
          </a>
          <nav aria-label="Main navigation" className="md:mt-10">
            <a href="#health" aria-current="page"
              className="flex items-center gap-2.5 rounded-lg bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-800">
              <Icon name="activity" className="size-4" /> System health
            </a>
          </nav>
        </div>
      </aside>
      <main id="health" tabIndex={-1} className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 md:py-12">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">System health</h1>
            <p className="mt-2 text-sm text-slate-600">Check the local API and database connections.</p>
          </div>
          <button type="button" onClick={() => void refresh()} disabled={refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold shadow-sm hover:bg-slate-50 disabled:cursor-wait disabled:text-slate-600">
            <Icon name="refresh" className={`size-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />
            {refreshing ? 'Checking…' : 'Refresh status'}
          </button>
        </header>
        <section aria-label="Health summary" aria-live="polite"
          className={`mt-7 flex items-start gap-3 rounded-lg border p-4 ${healthy ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-slate-200 bg-white'}`}>
          <span className={`grid size-8 shrink-0 place-items-center rounded-full ${healthy ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
            <Icon name={healthy ? 'check' : 'info'} className="size-4" />
          </span>
          <div>
            <p className="text-sm font-semibold">{summary.title}</p>
            <p className="mt-1 text-sm leading-5 opacity-90">{summary.detail}</p>
          </div>
        </section>
        <div className="mt-5 grid gap-4 sm:grid-cols-2" aria-busy={refreshing}>
          <ServiceCard title="Backend API" description="FastAPI process liveness." icon="server"
            endpoint="/api/v1/health/live" status={health.api} />
          <ServiceCard title="PostgreSQL" description="Database and pgvector readiness." icon="database"
            endpoint="/api/v1/health/ready" status={health.database} />
        </div>
        {health.checkedAt && (
          <p className="mt-5 text-sm text-slate-600">
            Last checked <time dateTime={health.checkedAt.toISOString()}>{health.checkedAt.toLocaleTimeString()}</time>
          </p>
        )}
      </main>
    </div>
  )
}
