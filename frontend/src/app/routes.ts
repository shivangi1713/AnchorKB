export const routes = {
  home: '/',
  health: '/health',
  register: '/register',
  login: '/login',
  account: '/account',
  workspaces: '/workspaces',
} as const

export const workspaceIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

export function workspacePath(id: string, settings = false) {
  return `/w/${id}${settings ? '/settings' : ''}`
}

export const publicNavigation = [
  { to: routes.home, label: 'Overview' },
  { to: routes.health, label: 'System health' },
] as const
