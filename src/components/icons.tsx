import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

/*
 * Inline 24px stroke icons. Kept as plain SVG so the app stays offline-ready
 * with no icon-font or package download, and so `currentColor` drives the
 * active/inactive nav states.
 */
const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

export function HomeIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.5v9a1 1 0 0 0 1 1H10v-5h4v5h3.5a1 1 0 0 0 1-1v-9" />
    </svg>
  )
}

export function SellIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.5 8.5h15l-1.2 10a1.5 1.5 0 0 1-1.5 1.3H7.2a1.5 1.5 0 0 1-1.5-1.3Z" />
      <path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5" />
      <path d="M12 12v4M10 14h4" />
    </svg>
  )
}

export function StockIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 8.2 12 4l8 4.2v2.1L12 14.5 4 10.3Z" />
      <path d="M4 10.3v2.1L12 16.6l8-4.2v-2.1" />
      <path d="M4 14.5v2.1l8 4.2 8-4.2v-2.1" />
    </svg>
  )
}

export function MoneyIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.2" y="6.5" width="17.6" height="11" rx="2.2" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M6.5 9.5v5M17.5 9.5v5" />
    </svg>
  )
}

export function MoreIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

/* Points back to the left; used by the shared page back link. */
export function ArrowLeftIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </svg>
  )
}

export function PlusIcon(props: IconProps) {
  return (
    <svg {...base} strokeWidth={2.4} {...props}>
      <path d="M12 5.5v13M5.5 12h13" />
    </svg>
  )
}
