# Docker quick start

From the repository root, run:

```bash
docker compose up --build
```

Then open `http://localhost:3000`. The first run installs npm dependencies and builds the Next.js hub and extension bundles; later runs reuse the image layers.

Use a different host port if 3000 is busy:

```bash
DISHA_PORT=3001 docker compose up --build
```

On Windows PowerShell:

```powershell
$env:DISHA_PORT=3001
docker compose up --build
```

Stop with `Ctrl+C`, or run `docker compose down`.

## What starts

The container runs the existing production Next.js hub (`npm run start --workspace @disha/web`) with `DISHA_HOST=0.0.0.0` so the port is reachable from the host. It serves:

- `/` — local demo console
- `/mock-portal` — offline backup flow
- `/demo/talk-track` — talk track and judge Q&A evidence
- `/dashboard` — grounding review
- `/api/*` — page/bridge/reasoner endpoints

The Chrome extension is built during the image build, but a browser extension cannot run inside the container. To test it, load `apps/extension/dist` as an unpacked extension in Chrome and point it at the container URL.

## Configuration

No `.env.local` file is needed just to start the hub. Without provider keys, Bolna/reasoner endpoints return their existing safe “unconfigured” responses.

If `.env.local` exists, `compose.yaml` passes it into the container at runtime. It is excluded by `.dockerignore`, so secrets are never copied into the image. Do not commit `.env.local`.

The optional `env_file.required: false` syntax needs Docker Compose v2.24 or newer. With older Compose, create an empty `.env.local` or remove that block.

## Troubleshooting

- `EADDRINUSE` or a port conflict: set `DISHA_PORT` as shown above.
- Build needs internet on the first run because `npm ci` downloads dependencies; later runs are cached.
- To force a clean rebuild: `docker compose build --no-cache`.
