import { Link } from 'react-router-dom'
import { formatKes } from '../i18n/formatKes'

export function HomePage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-sm font-medium text-[#5d6e62]">Karibu!</p>
        <h1 className="mt-1 text-2xl font-bold">Your business, at a glance</h1>
      </div>

      <div className="rounded-2xl bg-[#087f4b] p-5 text-white">
        <p className="text-sm">Sales today</p>
        <p className="mt-1 text-3xl font-bold">{formatKes(0)}</p>
        <p className="mt-2 text-sm">Jua faida yako</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/sales"
          className="flex min-h-12 items-center justify-center rounded-xl bg-white px-4 py-3 text-center font-semibold text-[#087f4b]"
        >
          Record a sale
        </Link>
        <Link
          to="/stock"
          className="flex min-h-12 items-center justify-center rounded-xl bg-white px-4 py-3 text-center font-semibold text-[#087f4b]"
        >
          View stock
        </Link>
      </div>
    </section>
  )
}
