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

- `src/db` — local IndexedDB database (Dexie)
- `src/features/stock` — stock screens
- `src/features/sales` — sales screens
- `src/features/money` — money screens
- `src/components` — shared UI components
- `src/i18n` — locale and KES formatting helpers

The production build precaches the app shell for offline use through its service worker.
