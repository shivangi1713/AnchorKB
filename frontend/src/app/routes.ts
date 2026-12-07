export const routes = {
  home: '/',
  health: '/health',
} as const

export const publicNavigation = [
  { to: routes.home, label: 'Overview' },
  { to: routes.health, label: 'System health' },
] as const
