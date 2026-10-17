import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'
import { FeaturePlaceholder } from './components/FeaturePlaceholder'
import { HomePage } from './components/HomePage'
import { MoneyPage } from './features/money/MoneyPage'
import { SalesPage } from './features/sales/SalesPage'
import { BatchDetailPage } from './features/stock/BatchDetailPage'
import { GeneralStockPage } from './features/stock/GeneralStockPage'
import { PackingListPage } from './features/stock/PackingListPage'
import { StockPage } from './features/stock/StockPage'

const navigation = [
  { to: '/', label: 'Home' },
  { to: '/sales', label: 'Sell' },
  { to: '/stock', label: 'Stock' },
  { to: '/money', label: 'Money' },
  { to: '/more', label: 'More' },
]

export default function App() {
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
            <p className="text-sm text-[#5d6e62]">Jua faida yako</p>
          </div>
        </header>

        <main className="flex-1 px-5 pb-24 pt-6">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/sales" element={<SalesPage />} />
            <Route path="/stock" element={<StockPage />} />
            <Route path="/stock/general" element={<GeneralStockPage />} />
            <Route path="/stock/:batchId" element={<BatchDetailPage />} />
            <Route
              path="/stock/:batchId/packing-list"
              element={<PackingListPage />}
            />
            <Route path="/money" element={<MoneyPage />} />
            <Route
              path="/more"
              element={
                <FeaturePlaceholder
                  title="More"
                  description="Settings and other tools will be available here."
                />
              }
            />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>

        <nav
          aria-label="Main navigation"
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
