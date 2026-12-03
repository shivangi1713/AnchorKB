import { describe, expect, it, vi } from 'vitest'
import { checkHealth } from './health'

function mockProbes(live: Response | Error, ready: Response | Error) {
  return vi.fn<typeof fetch>().mockImplementation(async (input) => {
    const result = String(input).endsWith('/live') ? live : ready
    if (result instanceof Error) throw result
    return result
  })
}

describe('health probes', () => {
  it('checks both same-origin endpoints without using the cache', async () => {
    const fetcher = mockProbes(Response.json({ status: 'ok' }), Response.json({ status: 'ok' }))
    const health = await checkHealth(new AbortController().signal, fetcher)
    expect(health).toMatchObject({ api: 'healthy', database: 'healthy', checkedAt: expect.any(Date) })
    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/v1/health/live', expect.objectContaining({ cache: 'no-store' }))
    expect(fetcher).toHaveBeenNthCalledWith(2, '/api/v1/health/ready', expect.objectContaining({ cache: 'no-store' }))
  })

  it('distinguishes database readiness failure from API liveness', async () => {
    const fetcher = mockProbes(
      Response.json({ status: 'ok' }),
      Response.json({ status: 'unavailable' }, { status: 503 }),
    )
    expect(await checkHealth(new AbortController().signal, fetcher)).toMatchObject({
      api: 'healthy', database: 'unavailable',
    })
  })

  it('does not report a database outage when the API cannot be reached', async () => {
    const fetcher = mockProbes(new TypeError('Network error'), new TypeError('Network error'))
    expect(await checkHealth(new AbortController().signal, fetcher)).toMatchObject({
      api: 'unavailable', database: 'unknown',
    })
  })

  it('rejects malformed payloads and generic proxy failures', async () => {
    const fetcher = mockProbes(
      Response.json({ status: 'unavailable' }),
      new Response('Proxy failure', { status: 503 }),
    )
    expect(await checkHealth(new AbortController().signal, fetcher)).toMatchObject({
      api: 'unavailable', database: 'unknown',
    })
  })
})
