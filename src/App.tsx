import { lazy, Suspense, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AppTutorial } from './components/AppTutorial'
import { hasCompletedTutorial } from './components/tutorialStorage'
import { AppPreferences } from './components/AppPreferences'
import { AppNav } from './components/BottomNav'
import { ConnectivityAndInstall } from './components/ConnectivityAndInstall'
import { DataPrivacyPage } from './components/DataPrivacyPage'
import { HelpPage } from './components/HelpPage'
import { HomePage } from './components/HomePage'
import { MorePage } from './components/MorePage'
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
  const [showTutorial, setShowTutorial] = useState(
    () => !hasCompletedTutorial(),
  )

  return (
    <BrowserRouter>
      {/* Phone: one column. Tablet/desktop: sidebar beside a wider content area. */}
      <div className="flex min-h-screen min-w-0 bg-canvas">
        <AppNav />

        <div className="flex min-w-0 flex-1 flex-col">
          {/*
            The sidebar carries the brand on tablet/desktop, so the header is
            phone-only. See .home-header in index.css for why the lockup is
            drawn in HTML rather than the banner image.
          */}
          <header className="home-header md:hidden">
            <img
              src="/soko-book-logo-192.png"
              alt=""
              width="40"
              height="40"
              className="size-10 shrink-0 rounded-[0.7rem] bg-surface p-[3px]"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold leading-tight tracking-tight sm:text-xl">
                Soko Book
              </h1>
              <p className="truncate text-xs font-medium text-white/85 sm:text-sm">
                {t('app.slogan')}
              </p>
            </div>
          </header>

          {/*
            Phone padding clears the bottom bar (57px) plus the iOS home
            indicator inset, with room to spare. Written as an explicit sum so
            raising the nav height cannot silently clip page content.
          */}
          <main className="mx-auto min-w-0 w-full max-w-3xl flex-1 px-5 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] md:px-8 md:pb-10 xl:max-w-6xl">
            {/*
              Status messages sit in normal flow at the top of the page.
              A fixed banner always covers whatever happens to be at that
              screen position on a short page, however much bottom padding is
              reserved -- that padding only moves scrolling content.
            */}
            <div className="mb-4 md:hidden">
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
                <Route
                  path="/more"
                  element={
                    <MorePage onStartTutorial={() => setShowTutorial(true)} />
                  }
                />
                <Route path="/more/settings" element={<SettingsPage />} />
                <Route path="/more/data" element={<DataPrivacyPage />} />
                <Route
                  path="/more/help"
                  element={
                    <HelpPage onStartTutorial={() => setShowTutorial(true)} />
                  }
                />
                <Route path="*" element={<HomePage />} />
              </Routes>
            </Suspense>
          </main>
        </div>
      </div>
      {showTutorial && <AppTutorial onClose={() => setShowTutorial(false)} />}
    </BrowserRouter>
  )
}
