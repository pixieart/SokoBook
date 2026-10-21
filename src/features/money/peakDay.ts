import type { DailySales } from './weeklySummary'

/**
 * Index of the best-selling day. Ties go to the earliest day so the highlight
 * stays put as the page re-renders. Returns -1 when nothing was sold.
 */
export function findPeakDayIndex(days: readonly DailySales[]): number {
  let peak = -1
  for (let index = 0; index < days.length; index += 1) {
    const total = days[index].total
    if (total <= 0) continue
    if (peak === -1 || total > days[peak].total) peak = index
  }
  return peak
}
