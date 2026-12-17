# Setup — sync and hosting

The app already works on a single device (data encrypted locally). These steps add **sync between phone and computer** (Supabase) and **hosting** (Vercel). About 15 minutes, once.

> Before you start: make sure **two-factor login is ON** for your GitHub, Vercel and Supabase accounts. They control the code and the server, so they are the real keys to the app.

## 1. Supabase project (database + login)

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**
   - Name: `expenses` · Region: **West EU (London)** (or Frankfurt)
   - Database password: generate one and keep it in your password manager (the app never needs it).
2. **SQL Editor** → New query → paste the whole of [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) → **Run**.
3. **Authentication → Users → Add user → Create new user**
   - Your email · **Password: generate a strong one in your password manager and save it there** (you'll sign in with it once per device) · tick **Auto confirm user**.
   - Already created the user with a random password? Delete it and add it again with a saved password.
4. **Authentication → Sign In / Providers**
   - Email: enabled.
   - **Allow new users to sign up: OFF** ← nobody else can create an account.
5. **Authentication → Multi-Factor** → TOTP (authenticator app): **enabled**.
6. *(No email template changes needed: the app doesn't send emails.)*
7. **Project Settings → API Keys**: copy
   - the **Project URL** (`https://xxxx.supabase.co`)
   - the **publishable key** (`sb_publishable_…`) — or the legacy `anon` key.

   ⚠️ Never copy or share the **secret / service_role** key. The app doesn't need it.

## 2. Vercel (hosting)

1. Push your copy to a GitHub repository of your own.
2. [vercel.com/new](https://vercel.com/new) → import the repo → Framework: **Vite** (auto-detected).
3. **Environment Variables**:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_KEY` = publishable key
4. **Deploy**. You get a URL like `https://expenses-xxxx.vercel.app`.
5. Back in Supabase → **Authentication → URL Configuration** → Site URL = that Vercel URL.
6. In `vercel.json`, replace `YOUR-PROJECT-REF` (it appears twice) with your Supabase project's reference. The app can only connect to the address written there.

## 3. First use

**Phone (Android, Chrome)**
1. Open the Vercel URL → menu ⋮ → **Install app**.
2. **Set up on this device** → save the recovery key (password manager or printed) → **Create passkey** (fingerprint).
3. **Settings → Sync** → email + password (autofilled by your password manager) → scan the QR code with your authenticator app → enter its code. Your data uploads (encrypted).

**Computer (Chrome, same Google account)**
1. Open the URL → **I already use it on another device** → sign in (email + password, then authenticator code).
2. **Unlock with fingerprint** — the passkey is synced by Google Password Manager. (Or use the recovery key.)

## 4. Auto-capture card payments (Android, own app)

After a £ card payment, the bank app shows something like *"Pagaste 12,40 GBP (14,26 €) en Noodle Bar"*. A moment later you get **"Tap to add to Expenses"** → tap → the app opens with **£12.40, the exact €14.26, the merchant and the payment time** filled in → pick a category.

This is done by **Expenses Capture**, a tiny app in [`android/`](android/) built for this project:
- **No internet permission** — Android does not let it open any connection. Its only permission is posting its own notification.
- No third-party code (no libraries, no ads, no analytics); under 30 KB.
- Android's notification access is all-or-nothing, so it is *shown* every notification; it ignores everything except the app you set as `bankPackage` and only forwards texts containing `GBP` or `£`. It stores nothing except when it last forwarded a payment and whether that worked.
- It hands the text to the Expenses app by **Android sharing**; the Expenses app's service worker receives it on the phone. The text is never put in a link, so it does not appear in Chrome history, and the Expenses app deletes it as soon as it reads it.

### a. Let the Expenses web app receive shares (once)
1. In Chrome on the phone open `about://webapks` → **Expenses** → **Update**. It applies after you close the app, with the phone **charging and on Wi-Fi** (can take a few minutes).
2. Check: select some text in any app → **Share** → **Expenses** is in the list.

### b. Install Expenses Capture
1. In `android/gradle.properties`, set `bankPackage` to your bank app's Google Play id and `expensesHost` to your Vercel address, without `https://`.
2. Build it on the computer: `cd android && ./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
3. Copy the APK to the phone (USB cable, or `adb install` with USB debugging on) and open it → allow installing from that source.
4. Open **Expenses Capture** and follow its checklist:
   1. **Notification access** → turn on *Expenses Capture*. If the switch is greyed out (Android blocks this for apps not from the Play Store): Settings → Apps → Expenses Capture → ⋮ → **Allow restricted settings**, then try again.
   2. **Expenses app can receive payments** → ✅ once step a is done.
   3. **Notifications** → allow.
5. Tap **Send a test payment** → a "Tap to add" notification appears → tap it → Expenses shows £4.50 · €5.32 · Test. Don't save it.
6. Make a small real card payment (a coffee) to check.

### Good to know
- Locked Expenses app: unlock with your fingerprint and the payment is waiting.
- Refunds and declined payments with a known wording are **not** added. Payments in € only are ignored (the app stores GBP).
- The same notification arriving twice is forwarded once; if one still slips through, the Add screen says **"Same payment already saved at 14:02 · discard"**.
- Nothing is saved until you pick a category; an un-tapped "Tap to add" just stays in the notification shade.
- The APK is signed with your computer's Android debug key (`~/.android/debug.keystore`). Keep it: updates must be signed with the same key. (Backing it up is optional — losing it only means uninstalling and reinstalling the app.)
- If Expenses' site data is ever cleared, open it once before the next payment (the receiver lives in its service worker).

## What the server can see

| Visible to Supabase | Encrypted (unreadable) |
|---|---|
| your email, login times, when each passkey was added | amounts (£/€), categories, merchants, notes |
| number of records, their ids | dates and times of expenses and trips |
| when each record was last changed | trip modes (bike/bus/tube) |
| whether a record is deleted | the data key (wrapped by passkey / recovery key) |

## Good to know

- Supabase's free plan **pauses a project after 7 days without use** and keeps **no backups** → use the app regularly and download the weekly encrypted backup (Settings → Backup).
- Lost phone: sign in on the computer, Settings → Passkeys → remove the phone's passkey. The phone learns of it the next time it syncs. Also sign out of all sessions in Supabase (Authentication → Users → your user).
- Lost recovery key **and** all passkeys = data unrecoverable. That's the price of nobody else being able to read it.
