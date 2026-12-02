# 06 — Run the pilot (free)

Push alerts need a secure (HTTPS) address; `localhost` is fine on your laptop,
but passengers' phones need a public HTTPS URL. A free tunnel gives you one
without paying for hosting.

```bash
cd server
npm install                     # once (installs web-push)
WAKA_ADMIN_KEY=choose-a-secret npm start     # http://localhost:3000

# in a second terminal (free, no account for quick tunnels):
cloudflared tunnel --url http://localhost:3000
# -> prints https://something.trycloudflare.com : open the SETUP page there
```

Open the setup page **through the tunnel URL**, so the links you share point at
it. The address changes each time the tunnel restarts; links shared earlier
stop working then. Keep the laptop on and awake during a trip.

- `server/data/vapid.json` holds the push keys. It is created on first start
  and git-ignored. Do not share or commit it. If you delete it, passengers must
  tap "Turn on alerts" again.
- iPhone: push works only after "Add to Home Screen". Android: works in the browser.
- Passengers who don't turn on alerts still see live updates on their page.
