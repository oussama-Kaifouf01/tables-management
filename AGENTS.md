# Codex Agent Instructions

## Strapi API Access

When a task needs live Strapi data, API credentials are already available as system environment variables. Do not ask the user where the API key is unless the environment variables are missing or the credentials fail.

Credential lookup order:

- First read system environment variables such as `STRAPI_API_TOKEN`, `STRAPI_PUBLIC_URL`, and related backend credentials from the process environment.
- Use local `.env` files only as a fallback or for local development context.
- `backend/.env` may contain local/shared Strapi values used by older local automation, but it is not the primary source of truth when system env vars are present.
- `web/backend/.env.example` documents the expected backend variables.
- `frontend/.env` may contain a local frontend API override.
- The production Strapi API base is `https://api.sheanswers.com`.
- Ignore stale ngrok values in `STRAPI_PUBLIC_URL` when they are offline; prefer `https://api.sheanswers.com` for production API reads.

Security rules:

- Never print API keys, JWTs, database passwords, Twilio tokens, ElevenLabs keys, OpenAI keys, or full `.env` contents.
- When checking env files, print only variable names or redact values as `***`.
- Do not commit copied secrets into source files, docs, scripts, or logs.
- Temporary scripts that read secrets must be deleted before finishing unless the user explicitly asks to keep them.

Recommended live Strapi read pattern:

```js
const fs = require('fs')

function readEnv(path) {
  const env = {}
  for (const line of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/)
    if (!match) continue
    env[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '')
  }
  return env
}

const fileEnv = fs.existsSync('backend/.env') ? readEnv('backend/.env') : {}
const token = process.env.STRAPI_API_TOKEN || fileEnv.STRAPI_API_TOKEN
const baseUrl = process.env.STRAPI_PUBLIC_URL || 'https://api.sheanswers.com'
const res = await fetch(`${baseUrl}/api/restaurants`, {
  headers: { Authorization: `Bearer ${token}` },
})
```

Use Strapi REST query parameters instead of raw database access when possible. Example:

```text
/api/restaurants?fields[0]=name&fields[1]=slug&pagination[pageSize]=100
```

If a task requires owner-scoped data, prefer authenticated backend endpoints that already enforce restaurant ownership, such as:

- `GET /api/restaurants/me`
- `GET /api/pwa-installs/me`
- `POST /api/she-answers/sync`

For public marketplace/customer-page data, use public endpoints:

- `GET /api/marketplace/restaurants/:slug`
- `GET /api/public/order-settings?slug=:slug`
- `GET /api/public/customer-profile?slug=:slug&phone=:phone`
- `POST /api/public/pwa-installs`

## Network And Sandbox

If a live API request fails with sandbox/network errors like `EACCES`, rerun the exact read-only command with the required network approval. If it fails with an HTTP error, inspect the status/body without exposing secrets.

## Backend Source Of Truth

Strapi source lives in `web/backend`.

Important areas:

- Public booking/order APIs: `web/backend/src/api/booking/controllers/public-booking.ts`
- SheAnswers prompt/tools: `web/backend/src/services/sheAnswersPrompt.ts`, `web/backend/src/services/sheAnswersTools.ts`
- SheAnswers admin/sync controller: `web/backend/src/api/she-answers/controllers/she-answers.ts`
- Restaurant owner endpoints: `web/backend/src/api/restaurant/controllers/restaurant.ts`

After backend schema or controller changes, run:

```bash
cd web/backend
npm.cmd run build
```

On Windows, use `npm.cmd` rather than `npm` in PowerShell to avoid script execution policy errors.

## Automated Checks And Commit Hook

- The full local check command is `node scripts/verify-all.mjs`. It runs the frontend build and Playwright tests, backend tests and build, and marketplace tests, typecheck, and build.
- The pre-commit hook is in `.githooks/pre-commit`. Enable it once per checkout with `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-git-hooks.ps1` on Windows, or `sh scripts/install-git-hooks.sh` on macOS/Linux or Git Bash.
- GitHub Actions runs the checks on every branch push and pull request. Manual workflow runs also run by default; skipping requires selecting the explicit `skip_checks` input.
- The local hook can be skipped for one commit with `SKIP_CHECKS=1`. Do not bypass the hook or set this variable unless the user explicitly asks to skip checks.
- See [docs/testing.md](docs/testing.md) for setup details and [docs/uat-inventory.csv](docs/uat-inventory.csv) for the automated UAT scenarios.
