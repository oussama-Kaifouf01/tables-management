# Automated Tests

The [UAT inventory](./uat-inventory.csv) maps the current automated scenarios to user-facing features across the restaurant app, backend helpers, and marketplace availability logic. It tracks whether each listed scenario has an automated test; it is not a claim that every product behavior is covered.

`Covered - added` identifies scenarios introduced with the inventory. Frontend Playwright cases use fixture data and stub API requests. Backend and marketplace cases are unit tests, and therefore do not prove live Strapi, payment, messaging, voice, or device integrations work. Screen checks marked as route smoke tests confirm the page opens and shows its primary view; they do not exercise every control on that page.

## Run checks locally

From the repository root, run each block in its own PowerShell session:

```powershell
Push-Location web/frontend
npm.cmd ci
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
Pop-Location
```

```powershell
Push-Location web/backend
npm.cmd ci
npm.cmd test
npm.cmd run build
Pop-Location
```

```powershell
Push-Location web/marketplace
npm.cmd ci
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
Pop-Location
```

The frontend browser tests use fixture data and stub API requests. The backend tests exercise booking classification, booking limits, and ASAP availability rules without connecting to Strapi or a database. Marketplace tests cover opening-hour schedules, available booking slots, and party durations.

## Automatic commits and pipeline checks

Install the repository hook once per checkout to run every web/backend check before each local commit:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-git-hooks.ps1
```

The hook runs `node scripts/verify-all.mjs` and stops the commit if any check fails. It runs the frontend build and Playwright suite, backend unit tests and build, and marketplace unit tests, typecheck, and build in sequence. Install the Playwright Chromium browser once with `cd web/frontend; npx.cmd playwright install chromium` if it is not already installed. The script can also be run directly at any time with `node scripts/verify-all.mjs`.

To skip the local hook for one PowerShell commit, set `$env:SKIP_CHECKS = '1'`, run `git commit`, then clear it with `Remove-Item Env:SKIP_CHECKS`. In Git Bash or macOS/Linux, use `SKIP_CHECKS=1 git commit ...`. Skipping is opt-in; normal commits run all checks.

GitHub Actions runs the same project checks on every branch push and every pull request. A manual `Pull Request CI` run executes all checks by default; its `Skip all checks` input must be selected explicitly to skip them. A skipped manual run does not change push or pull-request behavior.

## Deployment

Pushes to `master` run the relevant app's checks before its existing image build and deployment steps. A failed check prevents that app's deployment job from running. The central `Pull Request CI / verify` check is the stable pull-request status to require in branch protection if merges must be blocked when checks fail.

ESLint is not part of the CI gate yet. The current frontend lint command reports existing errors across the codebase; add it to the gate after those are addressed.
