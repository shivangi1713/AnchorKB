import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from './app/AppShell'
import { AuthProvider } from './app/AuthProvider'
import { createQueryClient } from './app/query'
import { routes } from './app/routes'
import { HealthPage } from './pages/HealthPage'
import { AccountPage, AuthPage, RequireAuth } from './pages/AuthPages'
import { NotFound, Overview } from './pages/PublicPages'
import { WorkspacesPage, WorkspaceRoute, WorkspaceSettings, WorkspaceSummary } from './features/workspaces/WorkspacePages'
import { KnowledgeBasesPage } from './features/workspaces/KnowledgeBasesPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={routes.home} element={<Overview />} />
        <Route path={routes.health} element={<HealthPage />} />
        <Route path={routes.register} element={<AuthPage mode="register" />} />
        <Route path={routes.login} element={<AuthPage mode="login" />} />
        <Route element={<RequireAuth />}>
          <Route path={routes.account} element={<AccountPage />} />
          <Route path={routes.workspaces} element={<WorkspacesPage />} />
          <Route path="/w/:w" element={<WorkspaceRoute />}>
            <Route index element={<WorkspaceSummary />} />
            <Route path="kbs" element={<KnowledgeBasesPage />} />
            <Route path="settings" element={<WorkspaceSettings />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>
    </QueryClientProvider>
  )
}
