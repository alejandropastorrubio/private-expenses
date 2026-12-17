# Design

How the app works inside and why. For what it does, see the [README](README.md).

## 1. Goals

- Add an expense in three steps at most: amount, category, saved.
- Work with no connection and sync later.
- Keep the same data on phone and computer.
- Never let the server see readable data.

Left out on purpose: bank connections, several users, budgets, recurring expenses and typing amounts in other currencies. Euros are calculated or taken from the bank's notification, never typed.

## 2. Architecture

```mermaid
flowchart TB
    P[Phone: installed web app] & C[Computer: same web app] -->|HTTPS| S
    P & C -.->|loads static files| V[Vercel: no data, no server code]
    S[(Supabase: login, encrypted rows, row-level security)]
    B[Bank notification] --> X[Expenses Capture: Android, no internet permission] -->|Android share| P
```

| Layer | Choice | Why |
|---|---|---|
| App | Vite, React, TypeScript | Common, small build |
| Offline | `vite-plugin-pwa` (Workbox) | Installable, opens without a connection |
| Storage | IndexedDB (`idb`) | Holds encrypted rows and what is still to upload |
| Encryption | WebCrypto, built into the browser | No crypto library to trust |
| Charts | Own SVG components | Fewer dependencies |
| Server | Supabase | Login, Postgres and row rules in one place |

## 3. Privacy and security

There are two separate locks. The **login** decides who can download the encrypted rows. The **data key** decides who can read them, and it exists only on your devices.

### Encryption (`src/lib/crypto.ts`, `src/lib/vault.ts`)

```
Data key (random AES-256, created on the device)
  ├─ wrapped by a key from the passkey's PRF output   ← daily: one fingerprint touch
  └─ wrapped by a key from the recovery key           ← emergencies: 160 random bits, shown once
```

- Both wrapping keys come from HKDF-SHA-256 with a random salt.
- Each record is encrypted with AES-256-GCM, a random 96-bit IV and the record's ID as associated data, so the server cannot swap one row's content for another's.
- Amount, category, shop, note, date and trips are all encrypted, and padded to blocks of 256 bytes so that the size does not give away the kind of record. The server sees the owner, the IDs, the timestamps, whether a row was deleted, and when each passkey was added.
- In daily use the data key is a non-extractable `CryptoKey`: page code can use it but cannot read it out. Adding a passkey or replacing the recovery key needs a readable copy for a moment, which is why both ask for the recovery key.
- The app locks after 5 minutes without use. You can change it to 1 hour, 1 day or never. Until then the key stays in IndexedDB, so reopening the app needs no touch.
- A new recovery key only takes effect once you confirm that you saved it. Closing the app halfway changes nothing.
- If you lose the recovery key and every passkey, the data is gone. That is the price of nobody else being able to read it.

### Login

- Email and password plus an authenticator app, once per device. Row rules require that two-factor session (`aal2`) for every row.
- Sign-ups are turned off. The owner's account is created by hand.

### What it does not protect against

- **Whoever controls the hosting.** Like any encrypted web app, it trusts the code it is served. Someone who took over the GitHub, Vercel or Supabase account could publish a version that leaks the key, so those accounts need two-factor login.
- **Whoever controls the database.** They cannot read anything, but they can delete rows, bring back old versions or replace the list of wrapped keys and so lock you out. The weekly backup file is the way back.
- **Someone holding a device already unlocked in the browser.** If the app is closed before it locks, the key is deleted the next time it opens. Until then, somebody with access to the browser profile and developer tools could use it.
- **A lost device that stays offline.** Removing a passkey or replacing the recovery key reaches each device when it syncs, and the data key itself does not change. Old backup files still open with the old keys.

### Other measures

- A strict content security policy limits connections to the app itself, Supabase and the two public data sources below. No third-party scripts, fonts or analytics.
- Outside requests carry no amounts or places: the exchange rate service gets the dates that have expenses, and the weather service gets the coordinates of central London.

## 4. Data

### Server

```sql
records (id, user_id, ciphertext, deleted, client_updated_at, updated_at)
vault   (user_id, meta, updated_at)   -- the wrapped copies of the data key
```

Full script: [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).

### Device

Once decrypted, a record is an `Expense`, a `Trip`, a `Club` or a `Session` ([`src/lib/types.ts`](src/lib/types.ts)). Money is stored as whole pence and cents. Each expense keeps whether its euro amount is exact (from the bank) or an estimate (European Central Bank rate).

### Sync (`src/lib/sync.ts`)

- Every change is written to the device first and marked as not uploaded.
- When there is a connection, the app uploads those rows and then asks for rows changed since the last sync. It reads one extra minute back, because a transaction can finish after a later timestamp was already seen.
- If two devices changed the same record, the latest change wins. A database trigger ignores older writes.
- Automatic updates, such as the final exchange rate, are stamped just after the version they build on ([`src/lib/stamp.ts`](src/lib/stamp.ts)). Otherwise a device that had been off for days could overwrite a newer edit, or bring back a deleted expense, only by refreshing a rate.

## 5. Card payments on Android

```
Bank notification → Expenses Capture → "Tap to add" → web app, already filled in → pick a category
```

- **Expenses Capture** (`android/`) is a small Java app with no dependencies and no internet permission. Android gives notification access to all notifications or none, so it ignores every app except the bank's.
- It needs a tap because Android 10 and later stop an app from opening another one from the background. A notification is dependable. A blocked launch would lose the payment without warning.
- The text travels through Android's share menu as a POST that the web app's service worker answers on the phone. It is never part of a web address, so it does not reach the browser history. If the service worker is not installed yet, the POST would go to the host, so the app must be opened once first.
- The web app reads the text, not the Android app. When the bank changes its wording, only [`src/lib/bankNotification.ts`](src/lib/bankNotification.ts) and its tests change.
- Refunds and declined payments are rejected when the text uses one of the known wordings. A payment already saved that day with the same pounds and euros shows a warning.
- Two known gaps: a second payment with exactly the same text within 2 minutes is taken as a repeat and ignored, and a payment opened but not saved is lost if Android closes the app.

## 6. Is the bike cheaper?

The Transport tab compares three options over the term days set in `src/lib/transportConfig.ts`:

| Option | Cost |
|---|---|
| Bike | Everything in the Bike category, plus the fares of the bus and Tube trips still taken |
| Bus | One bus pass per term, with the 30% student discount |
| Tube | One Zones 1–2 Travelcard per term, with the 30% student discount |

### Pricing the trips (`src/lib/fares.ts`)

Trips are priced by the app because the real charge arrives a day later and mixed with other costs.

1. Each trip gets its fare: Tube peak or off-peak, or bus, free within 60 minutes of the first one. A return logged in one tap has both legs at the same minute, and both pay.
2. Each day is limited by the daily cap. A day runs from 04:30 to 04:29.
3. Each week, Monday to Sunday, is limited by the weekly cap.

Fares are stored in rows with a start date, so old trips keep their old price.

### Pass prices

Passes for odd periods are estimated as `monthly × whole months + monthly / 30 × extra days`, then the discount. The chart spreads each pass evenly over its term, so "so far" comparisons are fair.

### Known gaps

- A return logged in one tap uses the same time for both legs, so both get the same peak or off-peak fare.
- Fares cover March 2026 to February 2027. The next ones must be added when they are published.
- The monthly bus pass from November 2026 is an estimate.
- The bike's resale value is not counted.

## 7. Cost per session

A club's cost is every expense linked to it. Divided by the sessions logged, it gives the real price of each one. With at least two sessions and two weeks of history, the app also projects where that price ends if the pace continues.
