// Checks the receiving table's QTY header names the current unit, and that the
// header still sticks once it is two lines. Run against the dev server:
//
//   npm run dev
//   node C:\Users\Hp\.codegpt\skills\browser-automation\browser.mjs \
//     http://localhost:5173/ --script ./qa/qty-header.mjs
//
// Expect: QTY (Pieces) as the default, QTY (Bales) after selecting bales, and
// position: sticky with the header visible after a 600px scroll.
export default async function run(page, ui) {
  await page.setViewportSize({ width: 1440, height: 900 })
  const before = await ui.snapshot()
  const english = before.match(/@(e\d+) button "[^"]*English"/)?.[1]
  if (english) await ui.click(english)
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('nav[aria-label]')].some(
        (n) => n.getBoundingClientRect().height > 0,
      ),
    { timeout: 15000 },
  )

  await page.evaluate(() => window.location.assign('/receiving'))
  await page.waitForTimeout(2200)
  await page
    .locator('input[placeholder="Supplier name"]')
    .fill('Gikomba Wholesalers')
  await page.waitForTimeout(1000)

  // 40 rows so the table is long enough to scroll.
  const lines = ['CODE,DESCRIPTION,CATEGORY,QTY,BP,SP']
  for (let i = 1; i <= 40; i++) {
    lines.push(`C${i},"Item ${i}",Trousers,10,${1000 + i},${2000 + i}`)
  }
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'long-delivery.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(lines.join('\r\n'), 'utf8'),
    })
  await page.waitForTimeout(3000)

  const headers = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('table thead th')].map((th) =>
        th.innerText.trim(),
      ),
    )
  const qtyHeader = () =>
    page.evaluate(() => {
      const th = [...document.querySelectorAll('table thead th')].find((c) =>
        /^(Qty|Idadi)/i.test(c.innerText.trim()),
      )
      if (!th) return null
      const spans = [...th.querySelectorAll('span')].map((s) =>
        s.innerText.trim(),
      )
      const rect = th.getBoundingClientRect()
      return {
        text: th.innerText.trim().replace(/\s+/g, ' '),
        lines: spans.length,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        top: Math.round(rect.top),
        position: getComputedStyle(th.closest('thead')).position,
      }
    })

  const asPiece = { headers: await headers(), cell: await qtyHeader() }

  const select = page
    .locator('select')
    .filter({ has: page.locator('option[value="bale"]') })
    .first()
  await select.selectOption('bale')
  await page.waitForTimeout(600)
  const asBale = { headers: await headers(), cell: await qtyHeader() }

  // Sticky still has to hold now that the header is two lines.
  await page.evaluate(() => window.scrollBy(0, 600))
  await page.waitForTimeout(400)
  const afterScroll = await qtyHeader()

  await page.screenshot({ path: '.qa-qtyheader.png' })

  return { asPiece, asBale, afterScroll }
}
