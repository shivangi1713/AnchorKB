import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppRoutes } from '../App'

function render(path: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

describe('public routes', () => {
  it('renders the landing, meaningful navigation, and a skip target', () => {
    const html = render('/')
    expect(html).toContain('A workspace for enterprise knowledge')
    expect(html).toContain('Implemented in the API')
    expect(html).toContain('Planned')
    expect(html).toContain('aria-label="Main navigation"')
    expect(html).toContain('href="#main-content"')
    expect(html).toContain('id="main-content"')
    expect(html).not.toMatch(/href="\/(?:login|register|search|assistant)"/)
  })

  it('directly renders system health with the current navigation item', () => {
    const html = render('/health')
    expect(html).toContain('<h1>System health</h1>')
    expect(html).toContain('aria-current="page"')
    expect(html).toContain('aria-live="polite"')
  })

  it('renders a safe fallback for unknown paths', () => {
    const html = render('/unknown')
    expect(html).toContain('<h1>Page not found</h1>')
    expect(html).toContain('Back to overview')
  })
})
