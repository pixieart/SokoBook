# Soko Book

**Jua faida yako** — know your profit.

Soko Book is an offline-first mobile bookkeeping app for small and wholesale
clothes traders in Gikomba, Nairobi. It helps traders track stock, sales, cash,
expenses, and credit without relying on a network connection or a server.

## The problem

Busy traders often need to keep track of changing stock, buying and selling
prices, daily sales, expenses, and customer debts while working with weak
internet and little time for paperwork. Soko Book brings those records together
on the phone and makes them available offline.

## Who it is for

Small and wholesale clothes traders, including traders buying and selling stock
at Gikomba Market in Nairobi. The interface is designed for phones, large touch
targets, short forms, and plain English and Kiswahili.

## Features

- Offline-first installable PWA; business records stay in local browser storage.
- Batches, item-level stock, packing-list entry and import, and receiving.
- Fast sales entry with cash, M-Pesa, and credit payment options.
- General stock, margins, slow-moving stock, and restock tracking.
- Weekly money summaries and monthly business evaluation.
- Customer-grouped credit balances with partial debt payments.
- Optional PIN lock and optional on-device record encryption with a recovery
  phrase.
- Full JSON backup/restore and CSV export.
- English and Kiswahili, larger text option, and install/offline indicators.
- WhatsApp feedback link; no third-party analytics.

The recovery phrase is required each time encrypted records are opened. Keep it
somewhere safe: Soko Book cannot recover encrypted records if the phrase is
lost. Backup files are readable JSON/CSV files and should also be kept private.

## Technology

- React, TypeScript, and Vite
- Tailwind CSS and React Router
- Dexie with IndexedDB for on-device business data
- `vite-plugin-pwa` for the service worker and installable app shell
- i18next / react-i18next for English and Kiswahili
- Vitest, ESLint, and Prettier

## Run locally

Requirements: Node.js 22.12+ (or a compatible current Node.js release) and npm.

```sh
npm install
Copy-Item .env.example .env
# Optional: set VITE_FEEDBACK_WHATSAPP_NUMBER to a country-code number,
# digits only, such as 254712345678.
npm run dev
```

To verify before a release:

```sh
npm test -- --run
npm run lint
npm run format:check
npm run build
npm run preview
```

The production files are written to `dist/`. The preview server lets you check
the production build locally, including the PWA assets.

## Deploy as a static site

The app uses browser-side routes. The repository includes rewrite rules for
both providers so direct visits and refreshes on nested routes return the app
shell.

### Vercel

1. Import this repository into Vercel.
2. Use the Vite defaults: build command `npm run build`, output directory
   `dist`, and no install command override.
3. In Project Settings → Environment Variables, add
   `VITE_FEEDBACK_WHATSAPP_NUMBER` with your WhatsApp number in international
   format, digits only (for example `254712345678`). The included
   `vercel.json` handles client-side route rewrites.
4. Deploy, then test a nested route, offline launch after the first visit, and
   installation on a phone.

### Netlify

1. Import this repository into Netlify.
2. Set build command `npm run build` and publish directory `dist`.
3. In Site configuration → Environment variables, add
   `VITE_FEEDBACK_WHATSAPP_NUMBER` with your WhatsApp number in international
   format, digits only (for example `254712345678`). The `public/_redirects`
   file is copied to the build output and handles client-side routes.
4. Deploy, then test a nested route, offline launch after the first visit, and
   installation on a phone.

The number is optional. Without it, the feedback link opens WhatsApp's contact
chooser with the message filled in. Vite embeds this public number in the
client-side build; do not put credentials or secrets in `VITE_*` variables.
Feedback is only sent if the user chooses to open WhatsApp. The app does not
include third-party analytics.

## Screenshots

Replace these placeholders with screenshots from a test/demo account. Do not
include a trader's real names, phone numbers, or business records without
permission.

| Home             | Sell             | Stock            |
| ---------------- | ---------------- | ---------------- |
| _Add screenshot_ | _Add screenshot_ | _Add screenshot_ |

| Money            | Debts            | Settings         |
| ---------------- | ---------------- | ---------------- |
| _Add screenshot_ | _Add screenshot_ | _Add screenshot_ |

## Results and case study

- **Trader feedback:** _Add findings after testing with permission._
- **Tasks completed / time saved:** _Add measured results; do not estimate._
- **Offline and low-end phone testing:** _Add device, browser, and results._
- **Deployment URL:** _Add the production URL after deployment._
