# Docker quick start

From the repository root, run:

```bash
docker compose up --build
```

Then open `http://localhost:3000`. `docker-compose.yml` maps host port **3000** to container port **3000**, so the Disha hub — not a default server page — is what you see.

The first run installs npm dependencies and builds the Next.js hub and extension bundles; later runs reuse image layers. Stop with `Ctrl+C`, or run `docker compose down`.

## Port

`docker-compose.yml` contains:

```yaml
ports:
  - "3000:3000"
```

If host port 3000 is busy, edit only the host side of that mapping, for example `"3001:3000"`, then run `docker compose up --build` again.

## What starts

The container runs the existing production Next.js hub (`npm run start --workspace @disha/web`) with `DISHA_HOST=0.0.0.0` so the port is reachable from the host. It serves:

- `/` — main screen and local demo console
- `/mock-portal` — offline backup flow
- `/demo/talk-track` — talk track and judge Q&A evidence
- `/dashboard` — grounding review
- `/api/*` — page/bridge/reasoner endpoints

The Chrome extension is built during the image build, but a browser extension cannot run inside the container. To test it, load `apps/extension/dist` as an unpacked extension in Chrome and point it at the container URL.

## Configuration — no secrets required

No `.env` or `.env.local` file is needed to start the hub and see the main screen. Without provider keys, live voice and strong-reasoner features return safe “not configured” / “key not set” messages while the offline demo still works.

`.env.example` lists every optional variable with placeholder values. Copy it to `.env.local` only if you want to enable live provider features. Never commit real keys.

If `.env.local` exists, `docker-compose.yml` passes it into the container at runtime. It is excluded by `.dockerignore`, so secrets are never copied into the image.

The optional `env_file.required: false` syntax needs Docker Compose v2.24 or newer. With older Compose, create an empty `.env.local` or remove that block.

## Public repository

Keep the GitHub repository public so judges can open it. Do not add real API keys, `.env.local`, logs, or build secrets to the repository or the Docker image.

## Troubleshooting

- `EADDRINUSE` or a port conflict: change the host side of the `ports` mapping in `docker-compose.yml`.
- Build needs internet on the first run because `npm ci` downloads dependencies; later runs are cached.
- To force a clean rebuild: `docker compose build --no-cache`.
