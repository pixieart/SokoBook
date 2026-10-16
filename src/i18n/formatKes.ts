const kesFormatter = new Intl.NumberFormat('en-KE', {
  maximumFractionDigits: 0,
})

export function formatKes(amount: number): string {
  return `KES ${kesFormatter.format(amount)}`
}
