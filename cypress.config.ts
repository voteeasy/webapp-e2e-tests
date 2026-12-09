import { defineConfig } from 'cypress'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export default defineConfig({
  projectId: '14eb45bb-bbc1-4aca-9714-0c6f910cc588',
  defaultBrowser: 'firefox',
  video: true,
  watchForFileChanges: false,
  e2e: {
    experimentalInteractiveRunEvents: true,
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(on, config) {
      on('before:run', async () => {
        try {
          const appUrl: unknown = config.env.app_url
          if (typeof appUrl !== 'string' || !appUrl) throw new Error()
          const url = new URL(appUrl.replace(/\/$/, '') + '/actuator/health/readiness')
          const response = await fetch(url, {
            headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(10_000),
          })
          if (response.status !== 200 || !response.headers.get('content-type')?.includes('application/json')) {
            throw new Error()
          }
          const health = await response.json() as { status?: string } | null
          if (health?.status !== 'UP') throw new Error()
        } catch {
          // Do not expose configuration values, response bodies or connection errors containing secrets.
          throw new Error('VoteEasy readiness check failed. No specs were started. Check app_url, application startup and database connectivity; GET /actuator/health/readiness must return HTTP 200 with JSON status UP within 10 seconds.')
        }
      })
      if (!existsSync(join(config.projectRoot, 'cypress.env.json'))) {
        console.warn(
          'Warning: cypress.env.json is missing. A local configuration is required to run the VoteEasy tests. '
          + 'Create your own cypress.env.json by copying cypress.env.json.example '
          + 'and entering your local application URL, tenants and credentials before running the tests.',
        )
      } else {
        const keysByFile: string[][] = []
        for (const file of ['cypress.env.json.example', 'cypress.env.json']) {
          try {
            const values: unknown = JSON.parse(readFileSync(join(config.projectRoot, file), 'utf8'))
            if (values === null || typeof values !== 'object' || Array.isArray(values)) {
              throw new Error('Expected a JSON object')
            }
            keysByFile.push(Object.keys(values).sort())
          } catch {
            // Parser and filesystem errors can contain private values; never print them.
            console.warn(`Warning: cannot compare configuration keys: ${file} is unreadable or is not a JSON object.`)
            break
          }
        }
        if (keysByFile.length === 2) {
          const [exampleKeys, localKeys] = keysByFile
          const missing = exampleKeys.filter((key) => !localKeys.includes(key))
          const unexpected = localKeys.filter((key) => !exampleKeys.includes(key))
          if (missing.length || unexpected.length) {
            console.warn(
              'Warning: configuration keys differ between cypress.env.json.example and cypress.env.json. '
              + `Missing from local file: ${JSON.stringify(missing)}. `
              + `Unexpected in local file: ${JSON.stringify(unexpected)}. `
              + 'Only key names are shown; environment and CLI overrides are not compared.',
            )
          }
        }
      }

      // Use Cypress's detected channels rather than assuming an OS-specific installation.
      const hasFirefoxChannel = (channel: string) => config.browsers.some(
        (browser) => browser.name === 'firefox' && browser.channel === channel,
      )
      if (config.defaultBrowser === 'firefox'
        && !hasFirefoxChannel('stable') && hasFirefoxChannel('dev')) {
        config.defaultBrowser = 'firefox:dev'
      }
      // Keep Firefox required if neither channel exists; explicit --browser still takes precedence.
      return config
    },
    specPattern: 'cypress/e2e/voteeasy/**/*.{js,jsx,ts,tsx}',
  },
})
