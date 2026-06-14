# Native setup (Capacitor) — steps that need your Mac

The web side of the Capacitor shell is done (config, plugins, status bar, splash,
deep-link listener, safe areas, build scripts). The steps below need toolchains
that aren't on the dev machine used so far. Run them on a Mac with Xcode.

App identity (edit in `capacitor.config.ts` if you want different):
- appId: `land.damo.kakomi`
- appName: `Kakomi`

## 1. Install toolchains
- **iOS:** Xcode (App Store) + CocoaPods → `sudo gem install cocoapods` (or `brew install cocoapods`).
- **Android:** Android Studio + JDK 17. Set `ANDROID_HOME` (e.g. `~/Library/Android/sdk`).

## 2. Add the native projects
```bash
cd spa
npm install
npm run build            # produces dist/
npx cap add ios
npx cap add android
npm run cap:sync         # build + copy web bundle + plugins into native
```

## 3. Point the app at the hosted API (device builds)
A phone can't reach `localhost:3000`. In `spa/.env.local` set:
```
VITE_API_BASE_URL=https://kakomi.club
```
Then rebuild + sync. CORS already allows `capacitor://localhost` / `https://localhost`
and `https://kakomi.club` (see `src/middleware.ts`).

## 4. Register the OAuth URL scheme (needed for Phase 4 native auth)
The deep-link listener (`src/lib/native.ts`) already routes `…://callback?code=…`
to the in-app `/callback`. Register the scheme natively:

**iOS** — `ios/App/App/Info.plist`, add inside the top `<dict>`:
```xml
<key>CFBundleURLTypes</key>
<array>
  <dict>
    <key>CFBundleURLSchemes</key>
    <array><string>land.damo.kakomi</string></array>
  </dict>
</array>
```

**Android** — `android/app/src/main/AndroidManifest.xml`, inside the main `<activity>`:
```xml
<intent-filter>
  <action android:name="android.intent.action.VIEW" />
  <category android:name="android.intent.category.DEFAULT" />
  <category android:name="android.intent.category.BROWSABLE" />
  <data android:scheme="land.damo.kakomi" />
</intent-filter>
```

Then in Supabase Auth → URL Configuration, add `land.damo.kakomi://callback` to the
redirect allow-list, and update the login OAuth `redirectTo` for native builds (Phase 4).

## 5. Open / run
```bash
npx cap open ios       # → run from Xcode on a simulator/device
npx cap open android   # → run from Android Studio
```

## Auth config (Phase 4 — needs dashboards, no code)

Code is done: unified `signInWithProvider` (`src/lib/auth.ts`) opens the system browser
on native (Google blocks embedded webviews), returns via the `land.damo.kakomi://callback`
deep link, and `/callback` exchanges the PKCE code. Google + Apple buttons are on
`/login` and `/signup`. Remaining is dashboard setup:

**Supabase → Authentication → Providers**
- Google: already enabled. Ensure it stays on.
- Apple: enable. Needs from Apple Developer: Services ID (client ID), Team ID, Key ID,
  and the `.p8` private key.

**Supabase → Authentication → URL Configuration**
- Add `land.damo.kakomi://callback` to the redirect allow-list (native deep link).
- Keep `https://<web-origin>/callback` for the web build.

**Apple Developer (developer.apple.com)**
- App ID with "Sign in with Apple" capability.
- A Services ID (used as the OAuth client ID) with Return URL = the Supabase callback
  `https://<project-ref>.supabase.co/auth/v1/callback`.
- A Sign in with Apple key (`.p8`) → give Key ID + key to Supabase.
- Guideline 4.8: Sign in with Apple is REQUIRED because Google sign-in is offered.

**Recommended upgrade (better iOS UX, less review risk):** use the native Sign in with
Apple dialog instead of the web flow on iOS — add `@capacitor-community/apple-sign-in`,
get the identity token + nonce, and call `supabase.auth.signInWithIdToken({ provider: 'apple', token, nonce })`.
The current OAuth-web flow works and satisfies 4.8; the native dialog is the polish step.

## Push notifications (Phase 6 — needs Firebase + APNs)

Code is done: client registration + token storage (`src/lib/push.ts`, wired in `native.ts`),
a `device_tokens` table (migration `00009`), a notify route (`/api/games/notify-turn`) the
mover's client calls after each turn, and the FCM v1 sender (`src/lib/push-send.ts`). The
sender no-ops until `FCM_SERVICE_ACCOUNT` is set, so nothing breaks pre-setup. Remaining:

1. **Apply the migration** `supabase/migrations/00009_create_device_tokens.sql` to Supabase.
2. **Firebase project** → add an Android app and an iOS app (use appId `land.damo.kakomi`).
   - Android: put `google-services.json` in `android/app/`.
   - iOS: put `GoogleService-Info.plist` in `ios/App/App/`.
3. **APNs** → in Firebase → Project Settings → Cloud Messaging, upload your APNs auth key (`.p8`)
   from Apple Developer (Keys → enable Apple Push Notifications service).
4. **Xcode** → add capabilities: Push Notifications + Background Modes → Remote notifications.
5. **Server creds** → create a Firebase service-account key (JSON), set it (stringified) as
   `FCM_SERVICE_ACCOUNT` env on the Next host (Vercel). One sender covers Android + iOS.

Notes: push fires on each completed turn (`broadcastAction`), scoped to 2-player games for v1.
Notification tap deep-links to `/play/:gameId`.

## Iterate
After any web change: `npm run cap:sync` (or `npm run cap:ios` / `npm run cap:android`
to build + sync + open in one step).
