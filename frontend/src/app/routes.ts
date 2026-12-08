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

export const MEMBER_PAGE_SIZE = 25

export function memberOffset(params: URLSearchParams) {
  const entries = params.getAll('membersOffset')
  if (entries.length !== 1 || !/^\d+$/.test(entries[0])) return 0
  const offset = Number(entries[0])
  return Number.isSafeInteger(offset) && offset % MEMBER_PAGE_SIZE === 0 ? offset : 0
}

export function memberSettingsPath(id: string, offset: number) {
  const path = workspacePath(id, true)
  return offset > 0 ? path + '?membersOffset=' + offset : path
}

export function knowledgeBasesPath(id: string, offset = 0) {
  const path = workspacePath(id) + '/kbs'
  return offset > 0 ? path + '?offset=' + offset : path
}

export const publicNavigation = [
  { to: routes.home, label: 'Overview' },
  { to: routes.health, label: 'System health' },
] as const
