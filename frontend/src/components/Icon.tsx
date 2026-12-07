import type { ReactNode } from 'react'

const paths = {
  anchor: <><circle cx="12" cy="5" r="2" /><path d="M12 7v14M8 12h8M4 13v2a8 8 0 0 0 16 0v-2M2 15l2-2 2 2m12 0 2-2 2 2" /></>,
  activity: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  server: <><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5m0 7c0 1.7-3.6 3-8 3s-8-1.3-8-3" /></>,
  refresh: <><path d="M20 10a8 8 0 0 0-14-4L3 9m0 0h5M3 9V4m1 10a8 8 0 0 0 14 4l3-3m0 0h-5m5 0v5" /></>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" /></>,
  shield: <path d="M12 22c5-2 8-5.5 8-11V6l-8-4-8 4v5c0 5.5 3 9 8 11Zm-3-10 2 2 4-4" />,
  book: <path d="M4 5h6a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H4V5Zm16 0h-6a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h5V5Z" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
} satisfies Record<string, ReactNode>

export function Icon({ name, className = 'size-5' }: {
  name: keyof typeof paths
  className?: string
}) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {paths[name]}
    </svg>
  )
}
