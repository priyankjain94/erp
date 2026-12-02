# Make My Space — phone app (Android and iOS)

One app for the team and for customers. It talks to the same server as the website
(`https://erp.makemyspace.in/api/v1`), so it reads and writes the **same database**: a lead added on a
phone shows on the website straight away, and the other way round.

Built with Expo SDK 58 (React Native 0.88), Expo Router, TypeScript.

## What is in it

**Team (login with mobile number, code on WhatsApp)**
- **Today**: calls due, clients waiting for a reply, your tasks, your installations; business numbers for owners.
- **Leads**: list and WhatsApp inbox, search, stage filters; add lead (follow-up date, product chips, ₹ preview,
  duplicate-number check); lead page with Call, log the call afterwards, stage, follow-up, WhatsApp chat
  (free text inside the 24-hour window, approved templates outside it), quotations, history.
- **Projects**: list with progress; project page (client call, map, items, payments, service requests, documents,
  activity); item page (move stage, send back with reason, boxes received, snags with photo, work timer,
  finish with checklist + after photo + customer OTP sign-off); new project from a won lead or a direct order.
- **Tasks**: for me / given by me / everyone; start, done (with photo proof), blocked, more time, hand over; new task.
- **More**: partners, team (tap to call), notifications, open the website, log out.
- Tabs follow each person's permissions (a project manager does not see Leads; an installer sees only their jobs).

**Customers (same login, "Customer")**
- Progress of every item, drawing approvals and change requests, change orders, payments, their team,
  service requests with photo and the happy code, rating, feedback at handover.

**Behind the scenes**
- Opens from the phone's saved copy, refreshes every 60 s and when brought to the front.
- Only changed data is downloaded (same `X-State-Have` sections as the website), gzip on every reply.
- Login kept in the phone's secure storage (Keychain / Keystore); one token renewal at a time.
- Double taps never create duplicates (the same save in flight is sent once; buttons show "Saving…").
- Push notifications: new task for you, new lead from Meta ads, client replied on WhatsApp, drawing ready
  for the customer. Tapping one opens that lead, task or item.

## Try it on your phone today (no build needed)

1. Install **Expo Go** from the Play Store / App Store.
2. On a computer: `cd apps/mobile && npm install && npx expo start`
3. Scan the QR code with the phone (Android: Expo Go; iPhone: Camera).
   Everything works except push notifications, which need a real build (below).

## Build the real apps (EAS, in the cloud — no Xcode or Android Studio needed)

One-time setup (needs your Expo account, free):
```bash
cd apps/mobile
npx eas-cli@latest login            # your Expo account
npx eas-cli@latest init             # creates the project and writes its id into app.json (push needs it)
```

**Android, installable file to share with the team (APK):**
```bash
npx eas-cli@latest build --platform android --profile preview
```
EAS gives a download link and QR code. Anyone can install it (allow "install unknown apps" once).

**Play Store:** `npx eas-cli@latest build -p android --profile production`, then
`npx eas-cli@latest submit -p android` (needs a Google Play developer account, one-time USD 25 fee).

**iPhone:** Apple requires an Apple Developer account (USD 99 a year). Then:
```bash
npx eas-cli@latest build --platform ios --profile production   # EAS creates the certificates
npx eas-cli@latest submit --platform ios                        # sends it to TestFlight / App Store
```
Team members install from TestFlight; customers from the App Store after Apple's review.

**Push notifications:** after `eas init`, Android works with the Firebase key EAS asks for on the first build
(`npx eas-cli@latest credentials`); iOS keys are created by EAS automatically.

**Updates without a new store release:** JavaScript changes can be pushed with
`npx eas-cli@latest update --channel production`.

## App identity
- Name: Make My Space · bundle / package id: `in.makemyspace.app` · URL scheme: `makemyspace://`
- Server: `extra.apiUrl` in `app.json` (or `EXPO_PUBLIC_API_URL` for a test server).
- Permissions declared up front: camera and photos (snag, installation and service photos), notifications.

## Check before committing
```bash
npx tsc --noEmit && npx expo lint
npx expo export --platform android --platform ios   # proves both phone bundles build
```
