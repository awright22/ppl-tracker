# Timer alerts on your phone

Sends a notification when a rest timer ends and PPL isn't on screen. It runs on
Cloudflare's free plan. No Apple developer account, no secrets to paste.

## Set up (once)

1. Make a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. In the Cloudflare dashboard, open **Workers & Pages**, create an application, and
   choose to **import a repository**. Connect GitHub and pick **ppl-tracker**.
   (You can give Cloudflare access to just that one repository.)
3. On the setup page:
   - **Project name**: `ppl-timer`
   - **Root directory** (may be under Advanced settings): `timer-push`
   - **Build command**: leave empty
   - **Deploy command**: `npx wrangler deploy` (the default)
   - If there's a checkbox for building other branches, turn it off.
4. Deploy. When it's done, copy the address it shows, like
   `https://ppl-timer.something.workers.dev`. Opening it should show `"ok":true`.
5. On your iPhone, open **PPL from its Home Screen icon** → **Settings** → **Timer alerts**.
   Paste the address, tap **Turn on**, then **Allow**.
6. Tap **Send a test** and lock the phone. The alert comes in about 5 seconds.

Optional: in the Worker's **Settings → Build**, set the build watch path to
`timer-push/*`, so it only redeploys when this folder changes.

## If no alert comes

- **Focus or Do Not Disturb** hides it. Allow PPL in that Focus's settings.
- **iPhone Settings → Notifications → PPL**: allow notifications, the lock screen and sounds.
- The phone needs signal when you log the set, and when the rest ends.
- If PPL is on screen when the rest ends, it chimes instead. That's on purpose.

## How it works

iOS freezes a web app when the phone locks, so PPL can't ring by itself. When you
log a set, it tells this Worker which timers are running. The Worker sets an alarm
for when the next one ends, then asks Apple to notify your phone. Skip, ±15 and
Finish update or cancel it.

The Worker stores your phone's notification address, the running timers'
exercise names, and a key pair it makes for itself the first time it runs. It never
sees your workouts. `worker.js` is the timer; `webpush.js` is the signing and
encryption that push notifications require.
