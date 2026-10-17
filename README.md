# Soko Book

Offline-first mobile bookkeeping for clothes traders. **Jua faida yako.**

## Getting started

```sh
npm install
npm run dev
```

## Checks

```sh
npm run build
npm run lint
npm test
npm run format:check
```

## Project structure

- `src/db` — local IndexedDB database (Dexie), batch-item stock, sale transactions, and profit/stock calculations
- `src/features/stock` — stock screens
- `src/features/sales` — sales screens
- `src/features/money` — money screens
- `src/components` — shared UI components
- `src/i18n` — locale and KES formatting helpers

The production build precaches the app shell for offline use through its service worker.

Existing batch and sale records are upgraded to item-level stock on the next app launch; each prior batch becomes a `Whole bale` item.

The database exposes profit per piece, margin, markup, batch profit, and stock value at buying and selling prices. Margin is the part of the selling price that is profit.

Packing lists can be entered by hand or imported from CSV and Excel files. Column choices are remembered on the device, invalid rows are shown before import, and paper-list photos stay in local IndexedDB storage. Download the CSV template from a batch's packing-list screen.

The Stock screen lets you add batches, track sold and remaining quantities, filter in-stock and sold-out batches, and highlight batches without a sale in the last 14 days. Open a batch to review its sales and realized profit.

The General stock screen groups all active items by category, supports search plus low-stock and slow-moving filters, and shows remaining stock values and expected profit.
