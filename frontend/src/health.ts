export type ServiceStatus = 'checking' | 'healthy' | 'unavailable' | 'unknown'

export interface HealthSnapshot {
  api: ServiceStatus
  database: ServiceStatus
  checkedAt: Date | null
}

export const initialHealth: HealthSnapshot = {
  api: 'checking', database: 'checking', checkedAt: null,
}

type ProbeResult = 'ok' | 'unavailable' | 'unexpected'
type Fetch = typeof globalThis.fetch

async function probe(
  fetcher: Fetch, endpoint: 'live' | 'ready', signal: AbortSignal,
): Promise<ProbeResult> {
  try {
    const response = await fetcher(`/api/v1/health/${endpoint}`, {
      signal, cache: 'no-store', headers: { Accept: 'application/json' },
    })
    if (response.status !== 200 && response.status !== 503) return 'unexpected'
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('status' in body)) return 'unexpected'
    if (response.status === 200 && body.status === 'ok') return 'ok'
    if (response.status === 503 && body.status === 'unavailable') return 'unavailable'
  } catch {
    return 'unexpected'
  }
  return 'unexpected'
}

export async function checkHealth(
  signal: AbortSignal,
  fetcher: Fetch = globalThis.fetch,
): Promise<HealthSnapshot> {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(8000)])
  const [live, ready] = await Promise.all([
    probe(fetcher, 'live', deadline),
    probe(fetcher, 'ready', deadline),
  ])
  return {
    api: live === 'ok' ? 'healthy' : 'unavailable',
    database: ready === 'ok' ? 'healthy' : ready === 'unavailable' ? 'unavailable' : 'unknown',
    checkedAt: new Date(),
  }
}
