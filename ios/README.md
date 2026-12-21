# PPL for iPhone

The same PPL, inside a native app. The page still loads from GitHub Pages, so web
changes arrive as before, without a new build. The app adds what a web page can't do:

- a rest countdown on the lock screen
- an alert when a rest ends, with no signal and no Cloudflare
- workouts saved straight to Apple Health

GitHub builds it and sends it to your phone through TestFlight. You don't need Xcode.

## Set up (once, easiest on a computer)

**1. Make a key** so GitHub can upload for you. In
[App Store Connect](https://appstoreconnect.apple.com/access/integrations/api):
**Users and Access → Integrations → App Store Connect API**. Request access if it asks.
Under **Team Keys**, add a key named `GitHub` with **Admin** access (signing in the cloud
needs Admin). Download the `.p8` file. Apple only lets you download it once.

**2. Give it to GitHub.** In this repo: **Settings → Secrets and variables → Actions →
New repository secret**. Add four:

| Name | Value |
|---|---|
| `APP_STORE_KEY` | everything in the `.p8` file, opened as text |
| `APP_STORE_KEY_ID` | the Key ID next to the key |
| `APP_STORE_ISSUER_ID` | the Issuer ID above the list of keys |
| `APPLE_TEAM_ID` | the Team ID under [Membership details](https://developer.apple.com/account#MembershipDetailsCard) |

The repo is public, but secrets aren't: nobody can read them back, and pull requests from
other people don't get them.

**3. Register the app.** Under [Identifiers](https://developer.apple.com/account/resources/identifiers/list),
add two App IDs: `com.awright22.ppl` with **HealthKit** checked, and `com.awright22.ppl.widget`.

**4. Add that page.** App Store Connect → **Apps → + → New App**. Platform iOS, any name
nobody else has used, bundle ID `com.awright22.ppl`, SKU `ppl`. It never gets published.

**5. Build it.** **Actions → iPhone app → Run workflow**. When it finishes, open the app's **TestFlight** tab, add an
**Internal Testing** group with automatic distribution on, and add yourself.

**6. On your phone**, install **TestFlight**, accept the invitation, and install PPL.

**7. Bring your history over.** In the old PPL: Settings → Google Sheet backup, and copy the
URL and token into the same place in the new one. Finish any workout in progress first,
because those stay on the device. Then delete the old one, so you only log in one place.

## Afterwards

Each build works for 90 days. GitHub makes a new one monthly, and TestFlight can install
it by itself. GitHub pauses monthly runs if the repo goes 60 days without a change; it
emails you, and one tap turns them back on.

## Files

- `App/WebView.swift` shows the page. `App/Bridge.swift` answers its requests, which come
  from `workout-pwa/src/native.js`.
- `App/RestTimers.swift` does alerts and the countdown. `Widget/` draws the countdown.
- `App/Health.swift` saves workouts. One already recorded by something else, such as the
  old shortcut or a watch, is never saved twice.
- `project.yml` describes the project. `xcodegen` turns it into one Xcode can open.
