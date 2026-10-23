import { useTranslation } from 'react-i18next'
import { formatKes } from '../../i18n/formatKes'
import { findPeakDayIndex } from './peakDay'
import type { DailySales } from './weeklySummary'

interface DailySalesChartProps {
  days: readonly DailySales[]
  language: string
}

/**
 * Horizontal bars, one per day, with the best day highlighted in lime over
 * the deep brand green. Ported from the reference design's single dotted bar,
 * kept as a solid fill here because dotted fills do not survive low-DPI
 * phone screens.
 */
export function DailySalesChart({ days, language }: DailySalesChartProps) {
  const { t } = useTranslation()
  const peakIndex = findPeakDayIndex(days)
  const maximum = Math.max(1, ...days.map((day) => day.total))
  const weekday = new Intl.DateTimeFormat(
    language === 'sw' ? 'sw-KE' : 'en-KE',
    { weekday: 'short' },
  )

  // An empty week renders a row of grey tracks, which reads as a broken chart.
  // Show the message instead of the bars.
  if (peakIndex === -1) {
    return (
      <p className="rounded-xl bg-surface-muted p-4 text-sm text-muted">
        {t('money.noDaily')}
      </p>
    )
  }

  return (
    <div role="img" aria-label={t('money.dailyChart')} className="space-y-2">
      {days.map((day, index) => {
        const isPeak = index === peakIndex
        const width =
          day.total === 0 ? 0 : Math.max(6, (day.total / maximum) * 100)
        return (
          <div
            key={day.date.toISOString()}
            className="grid grid-cols-[3.5rem_1fr_auto] items-center gap-2 text-sm"
          >
            <span className={isPeak ? 'font-semibold text-ink' : 'text-muted'}>
              {weekday.format(day.date)}
            </span>
            <div className="h-7 overflow-hidden rounded-full bg-line-soft">
              {width > 0 && (
                <div
                  className={`flex h-full items-center justify-end rounded-full pr-2 ${
                    isPeak ? 'bg-brand-800' : 'bg-brand-500'
                  }`}
                  style={{ width: `${width}%` }}
                >
                  {isPeak && day.total > 0 && (
                    <span
                      aria-hidden="true"
                      className="block size-2 rounded-full bg-accent-lime"
                    />
                  )}
                </div>
              )}
            </div>
            <span
              className={`min-w-20 text-right ${
                isPeak ? 'font-bold text-ink' : 'font-semibold text-ink-soft'
              }`}
            >
              {day.total === 0 ? '—' : formatKes(day.total)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
