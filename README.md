# webapp-e2e-tests

End-to-end tests for the VoteEasy web application.

# Installation instructions

## Get Cypress

```sh
npm install cypress --save-dev
npx cypress open
```

## Get TypeScript support

```sh
npm install typescript --save-dev
```

Create a `tsconfig.json` file.

# Running the tests

See [business workflow coverage](docs/e2e-coverage.md) for the additional lifecycle,
validation, privacy and authorisation scenarios, currently reproduced application
defects and the safety boundary around the protected master organisation.

1. Start a local VoteEasy instance with the required roles and initial meetings.
   Run the appropriate command from the VoteEasy application project:

   ```sh
   ./sh/cleanUpDBAndStartDocker.sh
   ```

   Alternatively, if the fresh database has already been prepared:

   ```sh
   ./mvnw -Pdevelopment spring-boot:run
   ```

2. Copy the checked-in template once, then enter your local application URL,
   tenants and credentials in `cypress.env.json`:

   ```sh
   cp cypress.env.json.example cypress.env.json
   ```

3. Install Firefox locally, then run the tests from this project:

   ```sh
   npx cypress run
   ```

   Alternatively, open the Cypress GUI:

   ```sh
   npx cypress open
   ```

Firefox is the default browser for both `npx cypress run` and `npx cypress open`.
`cypress.config.ts` uses Cypress's detected browser list: it prefers stable
Firefox (`firefox`) and automatically selects Firefox Developer Edition
(`firefox:dev`) if only that channel is available, including on Linux. No
OS-specific commands or configuration changes are needed.

Cypress does not install Firefox for you. If neither channel is detected, the
Firefox default remains in place and Cypress reports the missing browser rather
than silently switching to another browser. To override the default for a run,
pass an explicit browser (this takes precedence over the automatic default):

```sh
npx cypress run --browser chrome
```

## Application readiness check

Before a run starts, `cypress.config.ts` requests
`<app_url>/actuator/health/readiness` without login or cookies. The application
must return HTTP 200 and JSON `{"status":"UP"}` within ten seconds. Redirects,
invalid responses, connection failures and a non-UP status abort the run before
any specs execute. This also applies to single-spec runs; interactive run events
are enabled for the Cypress GUI.

## Running a single test

The application and local configuration must be prepared as described above.
Use a dedicated test instance. Tests must support repeated runs against the
existing database without a reset between runs; database preparation is handled
outside this project.

### Multi-user voting coverage

`14multiuser_voting_spec.ts` uses both seeded regular accounts in the configured
`tenant`, together with that organisation's administrator. Configure
`another_regular_user` and `another_regular_pw` as shown in the template.

The spec verifies exact vote distributions across two proposals, duplicate-vote
protection after a fresh login, result visibility after closing, meeting-specific
eligibility, stale submissions after leaving, invalid options and forbidden
proposal administration by regular users. It creates uniquely named meetings
and removes only those meetings in `afterEach`, including after a failed test.
The seeded accounts are neither changed nor deleted. Meeting participation
history may be created as part of these workflows.

The VoteEasy specs and Cypress support files use TypeScript. Shared workflows
in `cypress/support/voteeasy.ts` handle login/logout, organisation creation and
deletion, token registration and cleanup after failed tests. Creation waits for
the HTTP response and the visible organisation row, rather than a fixed delay;
successful registration and login are checked explicitly. Spec 09 deliberately
uses organisation names containing `13` to cover the former login-separator bug.

To run just one **spec file**, use `--spec`:

```sh
npx cypress run --spec "cypress/e2e/voteeasy/00login_logout_spec.ts"
```

This runs **all test cases in that file**, not just one test case.

To run **exactly one test case**, temporarily add `.only` to a `describe`
containing just that test. For example, in
`cypress/e2e/voteeasy/00login_logout_spec.ts`, change the existing logout-message
block to:

```ts
describe.only('VoteEasy Logout message', () => {
    voteEasyIt('Show login page with success message after logout', ['app_url'], (env) => {
        cy.visit(env.app_url + '/login?lang=de&success')
        cy.get('.alert').contains('Sie haben sich erfolgreich abgemeldet')
    })
})
```

Then run the `--spec` command above. Only this test case runs; the other test
cases in the file are skipped. If the chosen test belongs to a `describe` with
multiple tests, temporarily wrap only its existing `voteEasyIt(...)` call in a
new `describe.only(...)` block instead.

The project helper `voteEasyIt` does not expose `.only`; use the enclosing
`describe.only` rather than `voteEasyIt.only`. For tests declared directly with
`it`, `it.only(...)` is also available.

Remove `.only` and any temporary wrapper afterwards, and do not commit them.
Keep `--spec` in the command: `.only` does not prevent other spec files from
running. Tests that rely on data created by earlier tests may not work in
isolation.

## Local VoteEasy configuration

Copy the checked-in template once and enter your local application URL,
tenants and credentials:

```sh
cp cypress.env.json.example cypress.env.json
```

A local configuration is required to run the VoteEasy tests. Create your own
`cypress.env.json` from `cypress.env.json.example` and enter your local application
URL, tenants and credentials before running the tests. Cypress displays a
startup warning if the file is missing.

When the local file exists, Cypress also compares its top-level keys with
`cypress.env.json.example` during startup, before any specs run. A warning lists
missing and unexpected keys in sorted order, without printing configuration
values. This comparison checks the files only, not environment or CLI overrides.
Matching key sets produce no warning. An unreadable file or invalid JSON object
produces a safe warning without printing file contents or parser errors.

These warnings do not block startup. If you supply configuration entirely via
environment variables or `--env`, the file can be omitted, but all required
configuration values must still be provided.

`cypress.env.json` is ignored by Git. Never commit real credentials to the
example or `cypress.config.ts`. Cypress loads the local JSON file automatically;
the VoteEasy tests read only their required values via `cy.env()` (Cypress 16)
using the typed helper in `cypress/support/voteeasy.ts`. Test titles do not
contain configured usernames, and configured passwords are not logged or
included in value assertions. Missing or empty configuration values fail with
a message containing only the key name.

All existing keys in `cypress.env.json.example` remain supported, including
`app_url`. Values can be overridden with `CYPRESS_` environment variables
(e.g. `CYPRESS_regular_user`, `CYPRESS_regular_pw`) or Cypress's `--env` option.
Use CI secrets/environment variables for passwords rather than CLI arguments.
Precedence: config `env` < `cypress.env.json` < environment variables < `--env`.

The URL-parameter login test uses the configured regular account, with URL
encoding for the parameter values. Negative tests intentionally retain invalid
users/tokens, and tenant workflows create temporary accounts with their own
test credentials. Cypress screenshots/videos and URLs may still contain
sensitive data; do not publish artefacts without checking them.

Run the VoteEasy tests against the configured application using Firefox:

```sh
npx cypress run
```

These tests create, change and delete application data. Use a dedicated test
instance with the necessary roles and initial meetings.

Check TypeScript and configuration loading without running browser tests or
reading local secrets:

```sh
npm run typecheck
npm run test:config
```

The configuration regression tests use fake values and verify all VoteEasy specs,
execution-time loading, required-key validation, password logging, URL
encoding, the missing local configuration warning and automatic Firefox channel
selection.

## GitHub Actions

The workflow in `.github/workflows/checks.yml` runs on pushes and pull requests
and can also be started manually. It uses Node.js 24 and runs the following
commands, with dependencies installed from the committed lockfile:

```sh
npm ci
npm run typecheck
npm run test:config
```

It also checks committed changes for whitespace errors.

These checks do not require a running VoteEasy instance, a database,
`cypress.env.json` or GitHub secrets. Cypress browser binary installation is
skipped with `CYPRESS_INSTALL_BINARY=0`.

This workflow checks the test project, not application behaviour. Full browser
E2E tests still run separately against the local installation prepared by the
external Docker setup.
