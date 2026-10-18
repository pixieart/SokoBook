import type { BatchItem, Expense, OwnerWithdrawal, Sale } from '../../db'

export interface MonthRange {
  start: Date
  end: Date
}

export interface CategoryEvaluation {
  category: string
  sales: number
  costOfGoods: number
  profit: number
  marginPercent: number | null
}

export interface ItemMovement {
  item: BatchItem
  quantitySold: number
  sales: number
}

export interface MonthlyEvaluation {
  range: MonthRange
  sales: number
  costOfGoods: number
  profit: number
  marginPercent: number | null
  expenses: number
  withdrawals: number
  unpaidCredit: number
  discountsGiven: number
  categories: CategoryEvaluation[]
  bestItems: ItemMovement[]
  slowestItems: ItemMovement[]
  itemsToRestock: BatchItem[]
}

export interface MonthlyEvaluationPdfLabels {
  brand: string
  sales: string
  cost: string
  profit: string
  margin: string
  notAvailable: string
  expenses: string
  withdrawals: string
  unpaidCredit: string
  discounts: string
  byCategory: string
  categoryLine: string
  bestItems: string
  slowestItems: string
  itemLine: string
  itemsToRestock: string
  restockLine: string
  none: string
}

export function getMonthRange(year: number, monthIndex: number): MonthRange {
  const start = new Date(year, monthIndex, 1)
  const end = new Date(year, monthIndex + 1, 1)
  return { start, end }
}

function isInMonth(date: Date, range: MonthRange): boolean {
  return date >= range.start && date < range.end
}

export function calculateMonthlyEvaluation(input: {
  range: MonthRange
  sales: readonly Sale[]
  items: readonly BatchItem[]
  expenses: readonly Expense[]
  withdrawals: readonly OwnerWithdrawal[]
}): MonthlyEvaluation {
  const sales = input.sales.filter(
    (sale) => !sale.isDeleted && isInMonth(sale.date, input.range),
  )
  const expenses = input.expenses.filter(
    (expense) => !expense.isDeleted && isInMonth(expense.date, input.range),
  )
  const withdrawals = input.withdrawals.filter(
    (withdrawal) =>
      !withdrawal.isDeleted && isInMonth(withdrawal.date, input.range),
  )
  const items = input.items.filter((item) => !item.isDeleted)
  const itemsById = new Map(input.items.map((item) => [item.id, item]))
  const itemTotals = new Map<number, { quantitySold: number; sales: number }>()
  const categoryTotals = new Map<
    string,
    { sales: number; costOfGoods: number }
  >()
  let salesTotal = 0
  let costOfGoods = 0
  let unpaidCredit = 0
  let discountsGiven = 0

  for (const sale of sales) {
    const item = itemsById.get(sale.itemId)
    const category = sale.categoryAtSale || item?.category || 'Other'
    const itemCost = sale.quantity * sale.buyingPriceAtSale
    salesTotal += sale.total
    costOfGoods += itemCost
    if (sale.paymentMethod === 'credit') unpaidCredit += sale.total
    discountsGiven +=
      Math.max(0, sale.listPrice - sale.unitPrice) * sale.quantity
    const itemTotal = itemTotals.get(sale.itemId) ?? {
      quantitySold: 0,
      sales: 0,
    }
    itemTotal.quantitySold += sale.quantity
    itemTotal.sales += sale.total
    itemTotals.set(sale.itemId, itemTotal)
    const categoryTotal = categoryTotals.get(category) ?? {
      sales: 0,
      costOfGoods: 0,
    }
    categoryTotal.sales += sale.total
    categoryTotal.costOfGoods += itemCost
    categoryTotals.set(category, categoryTotal)
  }

  const expenseTotal = expenses.reduce(
    (sum, expense) => sum + expense.amount,
    0,
  )
  const withdrawalTotal = withdrawals.reduce(
    (sum, withdrawal) => sum + withdrawal.amount,
    0,
  )
  const profit = salesTotal - costOfGoods - expenseTotal
  const movements = items
    .map((item) => {
      const totals = itemTotals.get(item.id)
      return {
        item,
        quantitySold: totals?.quantitySold ?? 0,
        sales: totals?.sales ?? 0,
      }
    })
    .sort(
      (left, right) =>
        right.quantitySold - left.quantitySold ||
        right.sales - left.sales ||
        left.item.name.localeCompare(right.item.name),
    )
  const categories = [...categoryTotals].map(([category, totals]) => {
    const categoryProfit = totals.sales - totals.costOfGoods
    return {
      category,
      sales: totals.sales,
      costOfGoods: totals.costOfGoods,
      profit: categoryProfit,
      marginPercent:
        totals.sales === 0 ? null : (categoryProfit / totals.sales) * 100,
    }
  })

  return {
    range: input.range,
    sales: salesTotal,
    costOfGoods,
    profit,
    marginPercent: salesTotal === 0 ? null : (profit / salesTotal) * 100,
    expenses: expenseTotal,
    withdrawals: withdrawalTotal,
    unpaidCredit,
    discountsGiven,
    categories,
    bestItems: movements.slice(0, 5),
    slowestItems: [...movements].reverse().slice(0, 5),
    itemsToRestock: items.filter(
      (item) =>
        item.restockLevel !== undefined &&
        item.quantityRemaining <= item.restockLevel,
    ),
  }
}

export function formatMonthlyEvaluationLines(
  report: MonthlyEvaluation,
  title: string,
  labels: MonthlyEvaluationPdfLabels,
): string[] {
  const lines = [
    labels.brand,
    title,
    '',
    `${labels.sales}: KES ${Math.round(report.sales).toLocaleString('en-KE')}`,
    `${labels.cost}: KES ${Math.round(report.costOfGoods).toLocaleString('en-KE')}`,
    `${labels.profit}: KES ${Math.round(report.profit).toLocaleString('en-KE')}`,
    `${labels.margin}: ${report.marginPercent === null ? labels.notAvailable : `${report.marginPercent.toFixed(1)}%`}`,
    `${labels.expenses}: KES ${Math.round(report.expenses).toLocaleString('en-KE')}`,
    `${labels.withdrawals}: KES ${Math.round(report.withdrawals).toLocaleString('en-KE')}`,
    `${labels.unpaidCredit}: KES ${Math.round(report.unpaidCredit).toLocaleString('en-KE')}`,
    `${labels.discounts}: KES ${Math.round(report.discountsGiven).toLocaleString('en-KE')}`,
    '',
    labels.byCategory,
    ...report.categories.map((category) =>
      labels.categoryLine
        .replace('{{category}}', category.category)
        .replace(
          '{{sales}}',
          `KES ${Math.round(category.sales).toLocaleString('en-KE')}`,
        )
        .replace(
          '{{profit}}',
          `KES ${Math.round(category.profit).toLocaleString('en-KE')}`,
        )
        .replace(
          '{{margin}}',
          category.marginPercent === null
            ? labels.notAvailable
            : `${category.marginPercent.toFixed(1)}%`,
        ),
    ),
    '',
    labels.bestItems,
    ...(report.bestItems.length
      ? report.bestItems.map((entry, index) =>
          labels.itemLine
            .replace('{{index}}', String(index + 1))
            .replace('{{item}}', entry.item.code ?? entry.item.name)
            .replace('{{quantity}}', String(entry.quantitySold)),
        )
      : [labels.none]),
    '',
    labels.slowestItems,
    ...(report.slowestItems.length
      ? report.slowestItems.map((entry, index) =>
          labels.itemLine
            .replace('{{index}}', String(index + 1))
            .replace('{{item}}', entry.item.code ?? entry.item.name)
            .replace('{{quantity}}', String(entry.quantitySold)),
        )
      : [labels.none]),
    '',
    labels.itemsToRestock,
    ...(report.itemsToRestock.length
      ? report.itemsToRestock.map((item) =>
          labels.restockLine
            .replace('{{item}}', item.code ?? item.name)
            .replace('{{quantity}}', String(item.quantityRemaining))
            .replace('{{level}}', String(item.restockLevel)),
        )
      : [labels.none]),
  ]
  return lines
}

function escapePdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

export function createMonthlyEvaluationPdf(
  report: MonthlyEvaluation,
  title: string,
  labels: MonthlyEvaluationPdfLabels,
): Blob {
  const lines = formatMonthlyEvaluationLines(report, title, labels)
  const pages: string[][] = []
  for (let index = 0; index < lines.length; index += 45) {
    pages.push(lines.slice(index, index + 45))
  }
  const objects: string[] = []
  const pageIds = pages.map((_, index) => 4 + index * 2)
  objects.push('<< /Type /Catalog /Pages 2 0 R >>')
  objects.push(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  )
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  pages.forEach((page, index) => {
    const pageId = 4 + index * 2
    const contentId = pageId + 1
    const commands = [
      'BT',
      '/F1 10 Tf',
      '48 794 Td',
      '14 TL',
      ...page.flatMap((line) => [`(${escapePdfText(line)}) Tj`, 'T*']),
      'ET',
    ].join('\n')
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
    )
    objects.push(
      `<< /Length ${new TextEncoder().encode(commands).length} >>\nstream\n${commands}\nendstream`,
    )
  })
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(new TextEncoder().encode(pdf).length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xrefOffset = new TextEncoder().encode(pdf).length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  return new Blob([pdf], { type: 'application/pdf' })
}
