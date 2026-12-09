import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const marketplaceEnvironment = {
  STRAPI_URL: 'http://127.0.0.1:1337',
  MARKETPLACE_API_KEY: 'ci-placeholder-key',
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: '',
}

const checks = [
  { name: 'Frontend build', directory: 'web/frontend', args: ['run', 'build'] },
  { name: 'Frontend Playwright', directory: 'web/frontend', args: ['run', 'test:e2e'], ci: true },
  { name: 'Backend unit tests', directory: 'web/backend', args: ['test'] },
  { name: 'Backend build', directory: 'web/backend', args: ['run', 'build'] },
  { name: 'Marketplace unit tests', directory: 'web/marketplace', args: ['test'], env: marketplaceEnvironment },
  { name: 'Marketplace typecheck', directory: 'web/marketplace', args: ['run', 'typecheck'], env: marketplaceEnvironment },
  { name: 'Marketplace build', directory: 'web/marketplace', args: ['run', 'build'], env: marketplaceEnvironment },
]

const translationCheck = spawnSync(process.execPath, [resolve(repositoryRoot, 'scripts/check-italian-ui.mjs')], { stdio: 'inherit' })
if (translationCheck.status !== 0) process.exit(translationCheck.status ?? 1)

for (const check of checks) {
  const label = `\n=== ${check.name} ===`
  process.stdout.write(`${label}\n`)

  const result = spawnSync(npmCommand, check.args, {
    cwd: resolve(repositoryRoot, check.directory),
    env: {
      ...process.env,
      ...(check.ci ? { CI: 'true' } : {}),
      ...check.env,
    },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })

  if (result.error) {
    process.stderr.write(`${check.name} could not start: ${result.error.message}\n`)
    process.exit(1)
  }

  if (result.status !== 0) {
    process.stderr.write(`${check.name} failed with exit code ${result.status ?? 'unknown'}.\n`)
    process.exit(result.status ?? 1)
  }
}

process.stdout.write('\nAll repository checks passed.\n')
