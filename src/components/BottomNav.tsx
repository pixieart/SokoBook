import type { ComponentType, SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { HomeIcon, MoneyIcon, MoreIcon, PlusIcon, StockIcon } from './icons'

interface NavItem {
  to: string
  label: string
  Icon: ComponentType<SVGProps<SVGSVGElement>>
}

/*
 * Five destinations. On phones Sell sits in the raised center button; on
 * tablet/desktop the nav becomes a sidebar and Sell is a full-width button.
 * Labels stay visible next to every icon: icons alone are not reliable for
 * low-literacy users.
 */
function navItems(t: (key: string) => string): NavItem[] {
  return [
    { to: '/', label: t('app.nav.home'), Icon: HomeIcon },
    { to: '/sales', label: t('app.nav.sell'), Icon: PlusIcon },
    { to: '/stock', label: t('app.nav.stock'), Icon: StockIcon },
    { to: '/money', label: t('app.nav.money'), Icon: MoneyIcon },
    { to: '/more', label: t('app.nav.more'), Icon: MoreIcon },
  ]
}

/* Nested routes light up their section, e.g. /stock/general -> Stock. */
function sectionMatcher(pathname: string) {
  return (to: string) =>
    to === '/' ? pathname === '/' : pathname.startsWith(to)
}

export function AppNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const isActive = sectionMatcher(pathname)
  const [home, sell, stock, money, more] = navItems(t)
  const sellActive = isActive(sell.to)

  return (
    <>
      {/* Phones: fixed bottom bar with a raised Sell button. */}
      <nav
        aria-label={t('app.nav.main')}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_-8px_rgb(25_41_31_/_0.15)] md:hidden"
      >
        <ul className="grid grid-cols-5 px-2">
          <NavItemLink item={home} active={isActive(home.to)} />
          <NavItemLink item={stock} active={isActive(stock.to)} />
          <li className="relative flex justify-center">
            <Link
              to={sell.to}
              aria-current={sellActive ? 'page' : undefined}
              className={`nav-fab flex items-center justify-center rounded-full transition-transform active:scale-95 ${
                sellActive
                  ? 'bg-accent-lime-700 text-on-accent'
                  : 'bg-accent-lime text-on-accent'
              }`}
            >
              <PlusIcon className="size-7" />
              <span className="sr-only">{sell.label}</span>
            </Link>
          </li>
          <NavItemLink item={money} active={isActive(money.to)} />
          <NavItemLink item={more} active={isActive(more.to)} />
        </ul>
      </nav>

      {/* Tablet and up: fixed sidebar. Sell leads, since it is the daily action. */}
      <nav
        aria-label={t('app.nav.main')}
        className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-4 border-r border-line bg-surface px-4 py-6 md:flex"
      >
        <h1 className="px-2 text-lg font-bold text-brand-500">Soko Book</h1>
        <Link
          to={sell.to}
          aria-current={sellActive ? 'page' : undefined}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-accent-lime px-4 font-bold text-on-accent shadow-sm transition-colors hover:bg-accent-lime-700"
        >
          <PlusIcon className="size-5" />
          {sell.label}
        </Link>
        <ul className="flex flex-col gap-1 border-t border-line-soft pt-4">
          <NavItemLink item={home} active={isActive(home.to)} variant="side" />
          <NavItemLink
            item={stock}
            active={isActive(stock.to)}
            variant="side"
          />
          <NavItemLink
            item={money}
            active={isActive(money.to)}
            variant="side"
          />
          <NavItemLink item={more} active={isActive(more.to)} variant="side" />
        </ul>
      </nav>
    </>
  )
}

function NavItemLink({
  item,
  active,
  variant = 'bottom',
}: {
  item: NavItem
  active: boolean
  variant?: 'bottom' | 'side'
}) {
  const { Icon, label, to } = item

  if (variant === 'side') {
    return (
      <li>
        <NavLink
          to={to}
          end={to === '/'}
          className={`flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors ${
            active
              ? 'bg-brand-50 text-brand-600'
              : 'text-muted hover:bg-canvas hover:text-ink'
          }`}
        >
          <Icon className="size-5" />
          <span>{label}</span>
        </NavLink>
      </li>
    )
  }

  return (
    <li className="min-w-0">
      <NavLink
        to={to}
        end={to === '/'}
        className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 pb-1 pt-2 text-[0.68rem] font-semibold leading-none transition-colors ${
          active ? 'text-brand-600' : 'text-muted'
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0 h-0.5 w-6 rounded-full transition-opacity ${
            active ? 'bg-brand-500 opacity-100' : 'opacity-0'
          }`}
        />
        <Icon className="size-6" />
        <span className="truncate">{label}</span>
      </NavLink>
    </li>
  )
}
