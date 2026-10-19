import { lazy, Suspense } from 'react'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AppPreferences } from './components/AppPreferences'
import { ConnectivityAndInstall } from './components/ConnectivityAndInstall'
import { HomePage } from './components/HomePage'
import { SettingsPage } from './components/SettingsPage'
const MonthlyEvaluationPage = lazy(() =>
  import('./features/money/MonthlyEvaluationPage').then((module) => ({
    default: module.MonthlyEvaluationPage,
  })),
)
const RestockPage = lazy(() =>
  import('./features/stock/RestockPage').then((module) => ({
    default: module.RestockPage,
  })),
)
const SalesPage = lazy(() =>
  import('./features/sales/SalesPage').then((module) => ({
    default: module.SalesPage,
  })),
)
const MoneyPage = lazy(() =>
  import('./features/money/MoneyPage').then((module) => ({
    default: module.MoneyPage,
  })),
)
const DebtsPage = lazy(() =>
  import('./features/money/DebtsPage').then((module) => ({
    default: module.DebtsPage,
  })),
)
const StockPage = lazy(() =>
  import('./features/stock/StockPage').then((module) => ({
    default: module.StockPage,
  })),
)
const GeneralStockPage = lazy(() =>
  import('./features/stock/GeneralStockPage').then((module) => ({
    default: module.GeneralStockPage,
  })),
)
const BatchDetailPage = lazy(() =>
  import('./features/stock/BatchDetailPage').then((module) => ({
    default: module.BatchDetailPage,
  })),
)
const PackingListPage = lazy(() =>
  import('./features/stock/PackingListPage').then((module) => ({
    default: module.PackingListPage,
  })),
)
const IncomingDeliveriesPage = lazy(() =>
  import('./features/stock/IncomingDeliveriesPage').then((module) => ({
    default: module.IncomingDeliveriesPage,
  })),
)

export default function App() {
  return (
    <AppPreferences>
      <ApplicationShell />
    </AppPreferences>
  )
}

function ApplicationShell() {
  const { t } = useTranslation()
  const navigation = [
    { to: '/', label: t('app.nav.home') },
    { to: '/sales', label: t('app.nav.sell') },
    { to: '/stock', label: t('app.nav.stock') },
    { to: '/money', label: t('app.nav.money') },
    { to: '/more', label: t('app.nav.more') },
  ]

  return (
    <BrowserRouter>
      <div className="mx-auto flex min-h-screen max-w-lg flex-col bg-[#f3f6f2]">
        <header className="flex items-center gap-3 border-b border-[#dfe7df] bg-white px-5 py-4">
          <img
            src="/soko-book-logo.png"
            alt=""
            className="size-12 rounded-xl"
            width="48"
            height="48"
          />
          <div>
            <p className="text-lg font-bold text-[#087f4b]">Soko Book</p>
            <p className="text-sm text-[#5d6e62]">{t('app.slogan')}</p>
          </div>
        </header>

        <main className="flex-1 px-5 pb-24 pt-6">
          <div className="mb-4">
            <ConnectivityAndInstall />
          </div>
          <Suspense fallback={<p role="status">{t('app.loading')}</p>}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/sales" element={<SalesPage />} />
              <Route path="/stock" element={<StockPage />} />
              <Route path="/stock/general" element={<GeneralStockPage />} />
              <Route path="/stock/restock" element={<RestockPage />} />
              <Route path="/receiving" element={<IncomingDeliveriesPage />} />
              <Route
                path="/receiving/:deliveryId"
                element={<IncomingDeliveriesPage />}
              />
              <Route path="/stock/:batchId" element={<BatchDetailPage />} />
              <Route
                path="/stock/:batchId/packing-list"
                element={<PackingListPage />}
              />
              <Route path="/money" element={<MoneyPage />} />
              <Route path="/money/debts" element={<DebtsPage />} />
              <Route
                path="/money/monthly"
                element={<MonthlyEvaluationPage />}
              />
              <Route path="/more" element={<SettingsPage />} />
              <Route path="*" element={<HomePage />} />
            </Routes>
          </Suspense>
        </main>

        <nav
          aria-label={t('app.nav.main')}
          className="fixed inset-x-0 bottom-0 mx-auto grid max-w-lg grid-cols-5 border-t border-[#dfe7df] bg-white px-2 pb-[env(safe-area-inset-bottom)]"
        >
          {navigation.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex min-h-12 items-center justify-center rounded-lg text-sm font-semibold ${
                  isActive ? 'text-[#087f4b]' : 'text-[#5d6e62]'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </BrowserRouter>
  )
}
