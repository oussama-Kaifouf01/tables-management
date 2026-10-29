# Local Setup

## Prerequisites

- Node.js 20 through 24.x
- npm
- Git
- Expo/EAS CLI for mobile app work
- Android Studio or device tooling when building/running Android apps locally

## Backend

```powershell
cd C:\TablesManagement\web\backend
npm ci
npm run dev
```

Default local API:

```text
http://localhost:1337
```

Important environment variables:

| Variable | Purpose |
| --- | --- |
| `HOST`, `PORT` | Strapi server binding |
| `DATABASE_CLIENT`, `DATABASE_FILENAME` | Local SQLite or external DB config |
| `JWT_SECRET`, `ADMIN_JWT_SECRET` | Auth signing secrets |
| `STRAPI_PUBLIC_URL` | Public backend URL used in generated SheAnswers tools |
| `FRONTEND_URL` | Frontend base URL for status links |
| `MARKETPLACE_URL` | Customer marketplace base URL (for example `https://sheanswers.com`) |
| `MARKETPLACE_API_KEY` | Long random key shared only by Strapi and the Next.js server |
| `ELEVENLABS_SECRET_KEY` | ElevenLabs API access |
| `DEEPSEEK_API_KEY` | DeepSeek API access for the web Assistant widget |
| `DEEPSEEK_MODEL` | Optional DeepSeek chat model override. Defaults to `deepseek-v4-flash` |
| `TWILIO_*` | Phone/SMS integration |
| `FIREBASE_*` | Push notification integration |

## Frontend

```powershell
cd C:\TablesManagement\web\frontend
npm ci
npm run dev
```

Frontend API resolution:

1. `VITE_API_URL`, if set.
2. `https://api.sheanswers.com` when hosted on `sheanswers.com`.
3. `http://<current-hostname>:1337` for local/LAN access.

Build:

```powershell
npm run build
```

E2E tests:

```powershell
npm run test:e2e
```

## Mobile Apps

The mobile apps live in independent repositories. A convenient workspace layout is:

```text
Projects/
|-- tables-management/
|-- sheanswers-order-receiver-app/
`-- restaurant-admin-order-app/
```

Clone them from GitHub:

```powershell
git clone https://github.com/oussama-Kaifouf01/sheanswers-order-receiver-app.git C:\Projects\sheanswers-order-receiver-app
git clone https://github.com/oussama-Kaifouf01/restaurant-admin-order-app.git C:\Projects\restaurant-admin-order-app
```

Receiver app:

```powershell
cd C:\Projects\sheanswers-order-receiver-app
npm ci
npm start
```

Admin order app:

```powershell
cd C:\Projects\restaurant-admin-order-app
npm ci
npm start
```

For APK builds and OTA updates, see [Mobile Apps](./mobile-apps.md).

## Common Validation

Enable checks before each local commit once per checkout:

```powershell
cd C:\TablesManagement
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-git-hooks.ps1
npx.cmd --prefix web/frontend playwright install chromium
```

On macOS/Linux or Git Bash, enable the same hook with `sh scripts/install-git-hooks.sh`.

The commit hook runs all checks. To opt out for a single PowerShell commit, set `$env:SKIP_CHECKS = '1'` before `git commit`, then remove it with `Remove-Item Env:SKIP_CHECKS`.

Run these before committing code that touches the web/backend:

```powershell
cd C:\TablesManagement\web\frontend
npm run build
```

```powershell
cd C:\TablesManagement\web\backend
npm run build
```

For `restaurant-admin-order-app`, regular `npm run typecheck` may stack overflow under some Node versions. A known workaround is:

```powershell
node --stack_size=8192 .\node_modules\typescript\lib\tsc.js --noEmit
```
