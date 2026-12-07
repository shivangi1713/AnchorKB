import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from './app/AppShell'
import { createQueryClient } from './app/query'
import { routes } from './app/routes'
import { HealthPage } from './pages/HealthPage'
import { NotFound, Overview } from './pages/PublicPages'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={routes.home} element={<Overview />} />
        <Route path={routes.health} element={<HealthPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><AppRoutes /></BrowserRouter>
    </QueryClientProvider>
  )
}
