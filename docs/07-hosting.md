# 07 — Hosting (permanent address)

The app is **deploy-ready**, but no host has been chosen or tested yet.
Free-tier terms change often and my web search could not confirm current
limits: **check each provider's own pricing page before choosing.**

## What the app needs from a host
- Run a long-lived Node 22 process (it keeps live connections open, so
  serverless hosts like Vercel/Netlify are a poor fit).
- HTTPS and a stable address (required for push alerts).
- A **persistent disk/volume** for `WAKA_DATA_DIR`. Without it, trips and
  every passenger's push subscription are lost whenever the host restarts.
- No sleeping: a host that spins down after inactivity can miss alerts.

## Configuration (environment variables)
| Variable | Purpose |
|---|---|
| `WAKA_ADMIN_KEY` | **Required when public.** Needed to create trips and to download backups. |
| `WAKA_DATA_DIR` | Folder on the persistent disk (Docker image uses `/data`). |
| `PORT` | Port to listen on (most hosts set this). |

`GET /healthz` is the health check. Run with `node server/src/server.js`, or
use the included `Dockerfile` (mount a volume at `/data`).

## Backups
`GET /api/admin/export?key=<WAKA_ADMIN_KEY>` downloads all trips as JSON. Do it
after each pilot trip. Push keys are never included.

## Options to evaluate (unverified)
1. **Your laptop + free tunnel** (docs/06): free, address changes, laptop must stay on.
2. **A free always-on container host:** only if it offers a persistent disk and no sleeping.
3. **A small paid VPS or Render-style service:** usually a few dollars a month; the most dependable.

Choose after the first real trip shows whether you need this at all.

## Not yet verified
- The `Dockerfile` has not been built (no Docker daemon available when it was written).
- No real host has been tried.
