export const routes = {
  home: '/',
  health: '/health',
  register: '/register',
  login: '/login',
  account: '/account',
} as const

export const publicNavigation = [
  { to: routes.home, label: 'Overview' },
  { to: routes.health, label: 'System health' },
] as const
