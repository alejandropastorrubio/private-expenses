# Private expenses

**An expense tracker for one person: add a payment in seconds on the phone, and nobody but you can read it.**

![Four screens of the app: adding an expense, the list, the monthly breakdown and the bike comparison](docs/screens.png)

<sub>All screenshots use invented data.</sub>

I built it for a year of living in London. I wanted to know where the money goes without giving a company my bank login, and to find out whether buying a bike beats a travel pass.

## What it does

<img src="docs/demo.gif" width="260" align="right" alt="Unlocking with a fingerprint, adding £12.40 for eating out, then checking the month">

- **Adding is quick:** type the amount, tap a category, done. It works offline, for example on the Tube.
- **Picks up card payments:** a small companion Android app reads the bank's payment notification and opens the expense already filled in, with the exact amount in pounds and euros.
- **Shows where it goes:** by category, day and weekday, in £ or €.
- **Answers one question properly:** is the bike cheaper than a bus or Tube pass? It prices every logged trip with peak fares, transfers and daily and weekly caps.
- **Cost per session:** what each sports membership really costs every time I turn up.
- **Same data on phone and computer,** synced.

<br clear="right">

## How the privacy works

```mermaid
flowchart LR
    F[Fingerprint] -->|unwraps| K[Data key]
    R[Recovery key, on paper] -->|unwraps| K
    K --> E[Encrypt on the device<br/>AES-256-GCM]
    E --> L[(Phone storage)]
    E -->|ciphertext only| S[(Server)]
```

- The data key is created on the device and never leaves it unencrypted. A passkey unlocks it, so there is no password to remember.
- Amounts, shops, dates and notes are all encrypted. The server sees IDs, times, a deleted mark and a blob.
- Downloading the blobs also needs a password and an authenticator code, enforced by database row rules.
- The Android companion has no internet permission. It can only hand the payment text to the installed web app on the same phone.
- No analytics, no third-party scripts. The exchange rate service gets the dates of your expenses, and the weather service gets the city.

The price of this design: lose every device and the recovery key, and the data is gone.

## Decisions worth explaining

| Decision | Why |
|---|---|
| No bank connection | It would give a third party the full history to save a few taps. Reading the notification gives the same data and stays on the phone. |
| Web app instead of a native one | One codebase for phone and computer, and it still installs and works offline. Only notification access needed native code. |
| Money stored as whole pence | Avoids rounding drift when adding up hundreds of amounts. |
| Last write wins when syncing | One user on two devices. Anything cleverer would be more code to get wrong. |
| Charts written by hand in SVG | Fewer dependencies inside an app whose whole point is trust. |

## Built with

React 19, TypeScript, Vite, IndexedDB, WebCrypto, Supabase (Postgres with row-level security), Vercel, and a Java companion app for Android. The code was written with Claude Code.

## Run it

```bash
npm ci
npm run dev     # works on one device without any account
npm test
```

Sync and hosting take about 15 minutes to set up: [SETUP.md](SETUP.md). How it works inside, including the fare calculations: [DESIGN.md](DESIGN.md).

## About this copy

This is the public copy of the app I built for myself. The private one has my own settings. Here the dates, bike prices and examples are invented, and the bank and the addresses are placeholders. To adapt it:

| What | Where |
|---|---|
| First day and term dates | `src/lib/config.ts`, `src/lib/transportConfig.ts` |
| Your Supabase project | `.env.local` and `vercel.json` |
| Your bank's app and your web address | `android/gradle.properties` |

## Limits

- One user. No sharing and no budgets.
- Android and Chrome are the tested path. Fingerprint unlock needs a browser that supports passkey encryption (PRF).
- Payment capture reads notifications in Spanish or English that give the amount in pounds. Other wordings need a change in `src/lib/bankNotification.ts`.
- The automated tests cover encryption, fares, notifications and which change wins when syncing. The sync with the server and the screens are only checked by hand.
- What the encryption does not protect against: [DESIGN.md](DESIGN.md#what-it-does-not-protect-against).
