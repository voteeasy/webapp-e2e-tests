const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { after, test } = require('node:test')
const vm = require('node:vm')

// Compile and test with fake values only; never read cypress.env.json or visit the app.
const root = path.resolve(__dirname, '..')
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'voteeasy-config-test-'))
after(() => fs.rmSync(output, { recursive: true, force: true }))
execFileSync(path.join(root, 'node_modules', '.bin', 'tsc'), [
    '--project', path.join(root, 'tsconfig.json'),
    '--outDir', output,
    '--module', 'node16',
    '--moduleResolution', 'node16',
], { cwd: root, stdio: 'pipe' })

function loadCypressConfig({ existsSync = () => true, readFileSync = () => '{}', warn = () => {},
    fetch = () => assert.fail('Unexpected network request'), } = {}) {
    const exports = {}
    const code = fs.readFileSync(path.join(output, 'cypress.config.js'), 'utf8')
    const factory = new vm.Script(`(function(exports, require) { ${code}\n})`).runInNewContext({
        console: { warn }, URL, AbortSignal, fetch,
    })
    factory(exports, (name) => {
        if (name === 'node:fs') return { existsSync, readFileSync }
        if (name === 'node:path') return path
        assert.equal(name, 'cypress')
        return { defineConfig: (config) => config }
    })
    return exports.default
}

test('Cypress warns about a missing local configuration without blocking startup', () => {
    for (const fileExists of [false, true]) {
        const warnings = []
        const checkedPaths = []
        const config = loadCypressConfig({
            existsSync: (filePath) => {
                checkedPaths.push(filePath)
                return fileExists
            },
            warn: (message) => warnings.push(message),
        })
        const resolved = {
            projectRoot: path.join(os.tmpdir(), 'fake-cypress-project'),
            defaultBrowser: 'firefox',
            browsers: [],
        }
        assert.equal(config.e2e.setupNodeEvents(() => {}, resolved), resolved)
        assert.deepEqual(checkedPaths, [path.join(resolved.projectRoot, 'cypress.env.json')])
        assert.equal(warnings.length, fileExists ? 0 : 1)
        if (!fileExists) {
            assert.match(warnings[0], /Warning: cypress\.env\.json is missing/)
            assert.match(warnings[0], /A local configuration is required to run the VoteEasy tests/)
            assert.match(warnings[0], /Create your own cypress\.env\.json/)
            assert.match(warnings[0], /copying cypress\.env\.json\.example/)
            assert.match(warnings[0], /before running the tests/)
        }
    }
})

test('startup reports missing and unexpected local keys before specs run, without values', () => {
    const warnings = []
    const reads = []
    const config = loadCypressConfig({
        readFileSync: (file, encoding) => {
            reads.push(path.basename(file))
            assert.equal(encoding, 'utf8')
            return file.endsWith('.example')
                ? JSON.stringify({ shared: 'example-secret', zMissing: 'secret', aMissing: 'secret' })
                : JSON.stringify({ shared: 'local-secret', zExtra: 'secret', aExtra: 'secret' })
        },
        warn: (message) => warnings.push(message),
    })
    const resolved = { projectRoot: '/fake-project', defaultBrowser: 'firefox', browsers: [] }
    assert.equal(config.e2e.setupNodeEvents(() => {}, resolved), resolved)
    assert.deepEqual(reads, ['cypress.env.json.example', 'cypress.env.json'])
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /Missing from local file: \["aMissing","zMissing"\]/)
    assert.match(warnings[0], /Unexpected in local file: \["aExtra","zExtra"\]/)
    assert.doesNotMatch(warnings[0], /secret/)
})

test('startup accepts equal key sets regardless of order or values', () => {
    const warnings = []
    const config = loadCypressConfig({
        readFileSync: (file) => file.endsWith('.example')
            ? '{"first":"example", "second":"example"}' : '{"second":"different", "first":"different"}',
        warn: (message) => warnings.push(message),
    })
    config.e2e.setupNodeEvents(() => {}, { projectRoot: '/fake-project', browsers: [] })
    assert.deepEqual(warnings, [])
})

test('startup reports one-sided key differences and ignores inherited object names', () => {
    for (const [example, local, expected] of [
        [{ required: 'secret' }, {}, 'Missing from local file: ["required"]. Unexpected in local file: []'],
        [{}, { extra: 'secret' }, 'Missing from local file: []. Unexpected in local file: ["extra"]'],
        [JSON.parse('{"__proto__":"secret"}'), {}, 'Missing from local file: ["__proto__"]'],
    ]) {
        const warnings = []
        const config = loadCypressConfig({
            readFileSync: (file) => JSON.stringify(file.endsWith('.example') ? example : local),
            warn: (message) => warnings.push(message),
        })
        config.e2e.setupNodeEvents(() => {}, { projectRoot: '/fake-project', browsers: [] })
        assert.equal(warnings.length, 1)
        assert.ok(warnings[0].includes(expected))
        assert.doesNotMatch(warnings[0], /secret/)
    }
})

test('missing local configuration does not attempt to read either configuration file', () => {
    const warnings = []
    const config = loadCypressConfig({
        existsSync: () => false,
        readFileSync: () => assert.fail('must not read configuration files'),
        warn: (message) => warnings.push(message),
    })
    config.e2e.setupNodeEvents(() => {}, { projectRoot: '/fake-project', browsers: [] })
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /cypress.env.json is missing/)
})

test('unreadable or invalid configuration produces safe non-blocking startup warnings', () => {
    for (const invalidFile of ['cypress.env.json.example', 'cypress.env.json']) {
        for (const invalid of ['{"password":"private-secret"', 'null', '[]', '42', '"private-secret"', undefined]) {
            const warnings = []
            const config = loadCypressConfig({
                readFileSync: (file) => {
                    if (path.basename(file) !== invalidFile) return '{}'
                    if (invalid === undefined) throw new Error('private-secret filesystem error')
                    return invalid
                },
                warn: (message) => warnings.push(message),
            })
            const resolved = { projectRoot: '/fake-project', browsers: [] }
            assert.equal(config.e2e.setupNodeEvents(() => {}, resolved), resolved)
            assert.equal(warnings.length, 1)
            assert.ok(warnings[0].includes(invalidFile))
            assert.match(warnings[0], /cannot compare configuration keys/)
            assert.doesNotMatch(warnings[0], /private-secret/)
        }
    }
})

test('readiness preflight runs once before specs with a timeout and without following redirects', async () => {
    const calls = []
    const config = loadCypressConfig({ fetch: async (url, options) => {
        calls.push({ url: String(url), options })
        return { status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ status: 'UP' }) }
    } })
    const events = {}
    config.e2e.setupNodeEvents((name, callback) => { events[name] = callback },
        { projectRoot: '/fake', browsers: [], env: { app_url: 'http://fake.invalid/context/' } })
    assert.deepEqual(Object.keys(events), ['before:run'])
    assert.equal(calls.length, 0)
    await events['before:run']()
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'http://fake.invalid/context/actuator/health/readiness')
    assert.equal(calls[0].options.redirect, 'manual')
    assert.ok(calls[0].options.signal instanceof AbortSignal)
})

test('readiness preflight aborts on invalid configuration, redirects, failures and non-UP responses without leaking secrets', async () => {
    for (const scenario of ['missing', 'invalid', 'redirect', 'unavailable', 'html', 'down', 'null', 'json-error', 'network', 'timeout']) {
        const config = loadCypressConfig({ fetch: async () => {
            if (['network', 'timeout'].includes(scenario)) throw new Error('private-secret')
            return {
                status: scenario === 'redirect' ? 302 : scenario === 'unavailable' ? 503 : 200,
                headers: new Headers({ 'content-type': scenario === 'html' ? 'text/html' : 'application/json' }),
                json: async () => {
                    if (scenario === 'json-error') throw new Error('private-secret')
                    return scenario === 'null' ? null : { status: 'DOWN', details: 'private-secret' }
                },
            }
        } })
        let preflight
        config.e2e.setupNodeEvents((_, callback) => { preflight = callback }, {
            projectRoot: '/fake', browsers: [], env: { app_url: scenario === 'missing' ? undefined
                : scenario === 'invalid' ? 'private-secret' : 'http://fake.invalid' },
        })
        await assert.rejects(preflight, (error) => {
            assert.match(error.message, /readiness check failed.*No specs were started/)
            assert.doesNotMatch(error.message, /private-secret/)
            return true
        })
    }
})

test('Firefox selection prefers stable and falls back to the detected dev channel', () => {
    for (const [browsers, expected] of [
        [[{ name: 'firefox', channel: 'stable' }], 'firefox'],
        [[{ name: 'firefox', channel: 'dev' }], 'firefox:dev'],
        [[{ name: 'firefox', channel: 'dev' }, { name: 'firefox', channel: 'stable' }], 'firefox'],
        [[{ name: 'chrome', channel: 'dev' }], 'firefox'],
        [[{ name: 'firefox', channel: 'nightly' }], 'firefox'],
        [[], 'firefox'],
    ]) {
        const config = loadCypressConfig()
        assert.equal(config.defaultBrowser, 'firefox')
        const resolved = { projectRoot: '/fake-project', defaultBrowser: config.defaultBrowser, browsers }
        assert.equal(config.e2e.setupNodeEvents(() => {}, resolved), resolved)
        assert.equal(resolved.defaultBrowser, expected)
        assert.equal(resolved.browsers, browsers)
    }
})

test('Firefox fallback preserves alternative defaults and explicit browser selection', () => {
    const config = loadCypressConfig()
    for (const defaultBrowser of ['chrome', 'firefox:stable', 'firefox:nightly']) {
        const resolved = { projectRoot: '/fake-project', defaultBrowser, browsers: [{ name: 'firefox', channel: 'dev' }] }
        config.e2e.setupNodeEvents(() => {}, resolved)
        assert.equal(resolved.defaultBrowser, defaultBrowser)
    }
    const browser = { name: 'chrome', channel: 'stable' }
    const resolved = {
        projectRoot: '/fake-project',
        defaultBrowser: 'firefox',
        browsers: [{ name: 'firefox', channel: 'dev' }, browser],
        browser,
    }
    config.e2e.setupNodeEvents(() => {}, resolved)
    assert.equal(resolved.defaultBrowser, 'firefox:dev')
    assert.equal(resolved.browser, browser)
})

function harness(values = {}) {
    const tests = []
    const calls = []
    const pending = []
    const chain = new Proxy({}, {
        get: (_, method) => (...args) => {
            calls.push({ method, args })
            // Browser callbacks are intentionally not executed in this unit test.
            return chain
        },
    })
    const context = vm.createContext({
        URL,
        URLSearchParams,
        describe: (_, define) => define(),
        it: (title, run) => tests.push({ title, run }),
        beforeEach: () => {},
        afterEach: () => {},
        cy: new Proxy({}, {
            get: (_, method) => method === 'env'
                ? (keys, options) => {
                    calls.push({ method, keys: Array.from(keys), options })
                    return { then: (callback) => pending.push(() => callback(new Proxy(values, {
                        get: (target, key) => {
                            assert.ok(keys.includes(key), `Undeclared environment key: ${String(key)}`)
                            return target[key]
                        },
                    }))) }
                }
                : (...args) => {
                    calls.push({ method, args })
                    return chain
                },
        }),
    })
    function load(relative) {
        const exports = {}
        const code = fs.readFileSync(path.join(output, relative), 'utf8')
        const factory = new vm.Script(`(function(exports, require) { ${code}\n})`).runInContext(context)
        factory(exports, (name) => {
            assert.equal(name, '../../support/voteeasy')
            return helper
        })
        return exports
    }
    const helper = load('cypress/support/voteeasy.js')
    return { tests, calls, pending, helper, load }
}

test('environment is loaded at execution time, only with requested keys and logging disabled', () => {
    const h = harness({ regular_pw: 'fake-secret' })
    let received
    h.helper.voteEasyIt('example', ['regular_pw'], (env) => { received = env.regular_pw })
    assert.equal(h.calls.length, 0)
    h.tests[0].run()
    assert.equal(received, undefined)
    assert.equal(h.calls.length, 1)
    assert.deepEqual(h.calls[0].keys, ['regular_pw'])
    assert.equal(h.calls[0].options.log, false)
    h.pending.shift()()
    assert.equal(received, 'fake-secret')
})

test('the additional regular account loads only its declared keys without logging', () => {
    const h = harness({ another_regular_user: 'fake-second-user', another_regular_pw: 'fake-second-password' })
    let received
    h.helper.voteEasyIt('second account', ['another_regular_user', 'another_regular_pw'], (env) => { received = env })
    h.tests[0].run()
    assert.deepEqual(h.calls[0].keys, ['another_regular_user', 'another_regular_pw'])
    assert.equal(h.calls[0].options.log, false)
    h.pending.shift()()
    assert.equal(received.another_regular_user, 'fake-second-user')
    assert.equal(received.another_regular_pw, 'fake-second-password')

    const missing = harness()
    missing.helper.voteEasyIt('missing second account', ['another_regular_pw'], () => assert.fail('must not run'))
    missing.tests[0].run()
    assert.throws(() => missing.pending.shift()(), /Missing or invalid VoteEasy configuration: another_regular_pw/)
})

test('missing, empty and non-string values fail without exposing other secrets', () => {
    for (const value of [undefined, '', 42, null]) {
        const h = harness({ regular_pw: value, admin_pw: 'must-not-appear' })
        let ran = false
        h.helper.voteEasyIt('example', ['regular_pw'], () => { ran = true })
        h.tests[0].run()
        assert.throws(() => h.pending.shift()(), (error) => {
            assert.match(error.message, /regular_pw/)
            assert.doesNotMatch(error.message, /must-not-appear/)
            return true
        })
        assert.equal(ran, false)
    }
})

test('login types credentials literally and never asserts or logs the password', () => {
    const h = harness()
    h.helper.login('http://fake.invalid', 'fake-tenant', 'fake-user', 'fake{password}')
    const passwordType = h.calls.find((call) => call.method === 'type' && call.args[0] === 'fake{password}')
    assert.equal(passwordType.args[1].log, false)
    assert.equal(passwordType.args[1].parseSpecialCharSequences, false)
    assert.ok(!h.calls.some((call) => call.method === 'should' && call.args.includes('fake{password}')))
})

test('login selects Remember-me only when explicitly requested', () => {
    for (const enabled of [false, true]) {
        const h = harness()
        h.helper.login('http://fake.invalid', 'fake-tenant', 'fake-user', 'fake-secret', 'success', enabled)
        const checkbox = h.calls.findIndex((call) => call.method === 'get' && call.args[0] === '#remember-me')
        assert.ok(checkbox >= 0)
        assert.equal(h.calls[checkbox + 1].method, enabled ? 'check' : 'uncheck')
        const submit = h.calls.findIndex((call) => call.method === 'get' && call.args[0] === '#login')
        assert.ok(checkbox < submit)
    }
})

test('password entry re-queries the input and verifies it without exposing the value', () => {
    const h = harness()
    h.helper.typePassword('#password', 'fake-secret')
    assert.deepEqual(h.calls.map((call) => call.method), ['get', 'clear', 'get', 'type', 'get', 'should'])
    for (const call of h.calls.filter((call) => ['get', 'clear', 'type'].includes(call.method))) {
        const options = call.method === 'clear' ? call.args[0] : call.args[1]
        assert.equal(options.log, false)
    }
    assert.equal(typeof h.calls.at(-1).args[0], 'function')
    assert.ok(!h.calls.some((call) => call.method === 'should' && call.args.includes('fake-secret')))
})

test('login checks actual success and explicitly supports expected failures', () => {
    const h = harness()
    h.helper.login('http://fake.invalid', 'fake-tenant', 'fake-user', 'fake-password')
    assert.ok(h.calls.some((call) => call.method === 'location' && call.args[0] === 'pathname'))
    assert.ok(h.calls.some((call) => call.method === 'get' && call.args[0] === '#logout'))
    const negative = harness()
    negative.helper.login('http://fake.invalid', 'fake-tenant', 'fake-user', 'fake-password', 'failure')
    assert.ok(negative.calls.some((call) => call.method === 'should' && call.args.includes('/login?error')))
    assert.ok(!negative.calls.some((call) => call.method === 'get' && call.args[0] === '#logout'))
})

test('session regression checks reload a protected page and do not follow request redirects', () => {
    const h = harness()
    h.helper.assertSessionPersists('http://fake.invalid/context')
    assert.equal(h.calls[0].method, 'visit')
    assert.equal(h.calls[0].args[0], 'http://fake.invalid/context/gatherings/?lang=de')
    const reload = h.calls.findIndex((call) => call.method === 'reload')
    assert.ok(reload > 0)
    assert.equal(h.calls[reload + 1].args[0], '#logout')
    const request = h.calls.find((call) => call.method === 'request').args[0]
    assert.equal(request.followRedirect, false)
    assert.equal(request.failOnStatusCode, false)
    assert.ok(h.calls.some((call) => call.method === 'should' && call.args.includes(200)))

    h.calls.length = 0
    h.helper.assertAnonymousAccess('http://fake.invalid/context')
    assert.equal(h.calls[0].args[0].url, 'http://fake.invalid/context/gatherings/')
    assert.equal(h.calls[0].args[0].followRedirect, false)
    assert.equal(h.calls[0].args[0].failOnStatusCode, false)
})

test('incomplete three-part login posts valid credentials without an organisation and without logging', () => {
    const h = harness({ app_url: 'http://fake.invalid', tenant: 'fake-tenant',
        regular_user: 'fake-user', regular_pw: 'fake-password' })
    h.load('cypress/e2e/voteeasy/00login_logout_spec.js')
    h.tests.find((entry) => entry.title.startsWith('Reject a login without')).run()
    h.pending.shift()()
    const request = h.calls.find((call) => call.method === 'request').args[0]
    assert.equal(request.method, 'POST')
    assert.equal(request.url, 'http://fake.invalid/login')
    assert.equal(request.form, true)
    assert.equal(request.log, false)
    assert.equal(request.followRedirect, false)
    assert.deepEqual(Object.keys(request.body).sort(), ['password', 'username'])
    assert.equal(request.body.username, 'fake-user')
    assert.equal(request.body.password, 'fake-password')
})

test('organisation creation waits for its request and scopes deletion to its own row', () => {
    const h = harness()
    h.helper.createTenant('http://fake.invalid', 'unique-test-tenant', 'fake-password')
    assert.ok(h.calls.some((call) => call.method === 'intercept' && call.args[0] === 'POST'))
    const requestWait = h.calls.findIndex((call) => call.method === 'wait' && call.args[0] === '@createTenant')
    assert.ok(requestWait >= 0)
    assert.equal(h.calls[requestWait + 1].method, 'contains')
    assert.ok(!h.calls.some((call) => call.method === 'wait' && typeof call.args[0] === 'number'))
    assert.ok(h.calls.some((call) => call.method === 'get' && call.args[0] === 'tr[data-cy="unique-test-tenant"]'))
    h.calls.length = 0
    h.helper.deleteTenant('http://fake.invalid', 'unique-test-tenant')
    assert.ok(h.calls.some((call) => call.method === 'get' && call.args[0] === 'tr[data-cy="unique-test-tenant"]'))
    assert.ok(h.calls.some((call) => call.method === 'within'))
})

test('token registration uses literal secret input and checks expected redemption failure', () => {
    const h = harness()
    h.helper.registerToken('http://fake.invalid', 'fake-token', 'fake{password}', 'failure')
    const passwords = h.calls.filter((call) => call.method === 'type' && call.args[0] === 'fake{password}')
    assert.equal(passwords.length, 2)
    passwords.forEach((call) => {
        assert.equal(call.args[1].log, false)
        assert.equal(call.args[1].parseSpecialCharSequences, false)
    })
    assert.ok(h.calls.some((call) => call.method === 'contains'
        && call.args[0] === 'Der Benutzername ist ungültig oder wurde bereits eingelöst.'))
})

test('URL login checks the home path without requiring a language query parameter', () => {
    for (const [appUrl, homePath] of [
        ['http://fake.invalid', '/'],
        ['http://fake.invalid/', '/'],
        ['http://fake.invalid/voteeasy', '/voteeasy/'],
        ['http://fake.invalid/voteeasy/', '/voteeasy/'],
    ]) {
        const h = harness({
            app_url: appUrl,
            tenant: 'fake-tenant',
            regular_user: 'fake-user',
            regular_pw: 'fake-password',
        })
        h.load('cypress/e2e/voteeasy/06urlParametersLogin_spec.js')
        h.tests[0].run()
        h.pending.shift()()
        const locationIndex = h.calls.findIndex((call) => call.method === 'location')
        assert.ok(locationIndex >= 0)
        assert.equal(h.calls[locationIndex].args[0], 'pathname')
        assert.equal(h.calls[locationIndex].args[1].timeout, 5000)
        assert.equal(h.calls[locationIndex + 1].method, 'should')
        assert.deepEqual(Array.from(h.calls[locationIndex + 1].args), ['eq', homePath])
        assert.ok(!h.calls.some((call) => call.method === 'should' && call.args.includes('/?lang=de')))
    }
})

test('tenant administration logs out and verifies login with the changed password', () => {
    // The settings workflow no longer changes passwords or deactivates tenants.
    for (const spec of ['03tenant_admin_spec.js']) {
        const h = harness({
            app_url: 'http://fake.invalid',
            tenant_admin_tenant: 'fake-master-tenant',
            tenant_admin_user: 'fake-master-admin',
            tenant_admin_pw: 'fake-master-password',
            tenant_admin_tenant_name: 'Fake Master Tenant',
        })
        h.load('cypress/e2e/voteeasy/' + spec)
        h.tests[0].run()
        h.pending.shift()()
        const successIndex = h.calls.findIndex((call) => call.method === 'contains'
            && call.args[0] === 'Sie haben Ihr Passwort erfolgreich verändert und können dies beim nächsten Login verwenden.')
        assert.ok(successIndex >= 0)
        const nameIndex = h.calls.findIndex((call) => call.method === 'get' && call.args[0] === '#name')
        const tenantName = h.calls[nameIndex + 1].args[0]
        const passwordTypes = h.calls.slice(0, successIndex).filter((call) => call.method === 'type')
        const newPassword = passwordTypes.at(-1).args[0]
        assert.equal(passwordTypes.at(-2).args[0], newPassword)
        const invitationIndex = h.calls.findIndex((call) => call.method === 'visit'
            && call.args[0].includes('/settings/invitation/'))
        assert.ok(invitationIndex > successIndex)
        const relogin = h.calls.slice(successIndex + 1, invitationIndex)
        assert.equal(relogin[0].method, 'get')
        assert.equal(relogin[0].args[0], '#logout')
        assert.equal(relogin[1].method, 'click')
        assert.equal(relogin[2].method, 'get')
        assert.equal(relogin[2].args[0], '#login')
        assert.deepEqual(Array.from(relogin[3].args), ['be.visible'])
        const loginTypes = relogin.filter((call) => call.method === 'type')
        assert.deepEqual(loginTypes.slice(0, 3).map((call) => call.args[0]), [tenantName, tenantName + '-admin', newPassword])
        assert.equal(loginTypes.length, 9)
        assert.deepEqual(loginTypes.slice(6).map((call) => call.args[0]), [tenantName, tenantName + '-admin', newPassword])
        assert.equal(loginTypes[2].args[1].log, false)
        const identityIndex = relogin.findIndex((call) => call.method === 'contains'
            && call.args[0] === 'Eingeloggt als: ' + tenantName + '-admin / tenantName')
        assert.ok(identityIndex >= 0)
        assert.deepEqual(Array.from(relogin[identityIndex + 1].args), ['be.visible'])

        // Deactivation must reject valid current credentials, not an obsolete password.
        const deactivatedIndex = h.calls.findIndex((call) => call.method === 'contains'
            && call.args[0] === 'Die Organisation wurde deaktiviert.')
        const loginErrorIndex = h.calls.findIndex((call, index) => index > deactivatedIndex
            && call.method === 'should' && call.args.includes('/login?error'))
        assert.ok(loginErrorIndex > deactivatedIndex)
        const deactivatedTypes = h.calls.slice(deactivatedIndex, loginErrorIndex).filter((call) => call.method === 'type')
        assert.deepEqual(deactivatedTypes.map((call) => call.args[0]), [tenantName, tenantName + '-admin', newPassword])
    }
})

test('gathering workflow selects its own meeting and proposal instead of list positions', () => {
    const h = harness({ app_url: 'http://fake.invalid', tenant: 'fake-tenant', admin_user: 'fake-admin', admin_pw: 'fake-password' })
    h.load('cypress/e2e/voteeasy/01admin_gathering_spec.js')
    h.tests[0].run()
    h.pending.shift()()
    const title = h.calls.find((call) => call.method === 'type' && /^E2E \d+ – Sitzung,/.test(call.args[0])).args[0]
    const proposal = h.calls.find((call) => call.method === 'type' && call.args[0].startsWith('VP1')).args[0]
    assert.ok(!h.calls.some((call) => ['first', 'last'].includes(call.method)))
    const agenda = h.calls.find((call) => call.method === 'type' && call.args[0].startsWith('Top 1,')).args[0]
    const option = h.calls.find((call) => call.method === 'type' && call.args[0].startsWith('Enthaltung,')).args[0]
    for (const value of [title, agenda, option]) {
        assert.ok(value.includes(','))
        assert.ok(value.includes('/'))
        assert.ok(value.includes('\\'))
    }
    const participation = h.calls.findIndex((call) => call.method === 'find'
        && call.args[0] === 'form[action*="/participation/participate/"] button')
    assert.deepEqual(Array.from(h.calls[participation - 1].args), ['tbody tr', title])
    for (const action of ['startVoting', 'endVoting']) {
        const index = h.calls.findIndex((call) => call.method === 'find'
            && call.args[0] === `a[href*="/votings/proposals/${action}/"]`)
        assert.equal(h.calls[index - 1].args[0], `tr[data-cy="${proposal}"]`)
    }
    const votes = h.calls.filter((call, index) => call.method === 'find'
        && call.args[0] === 'a[href*="/votings/vote/"]'
        && h.calls[index - 1].args[0] === `tr[data-cy="${proposal}"]`)
    assert.equal(votes.length, 2)
})

test('invitation settings configure eleven numeric tenant-wide tokens before generation', () => {
    const h = harness({
        app_url: 'http://fake.invalid', tenant_admin_tenant: 'fake-master',
        tenant_admin_user: 'fake-admin', tenant_admin_pw: 'fake-password',
    })
    h.load('cypress/e2e/voteeasy/05tsettings_invitation_workflow_spec.js')
    h.tests[0].run()
    h.pending.shift()()
    const key = h.calls.findIndex((call) => call.method === 'type' && call.args[0] === 'usertoken.count.max')
    const invitations = h.calls.findIndex((call) => call.method === 'visit' && call.args[0].includes('/settings/invitation/'))
    assert.ok(key >= 0 && invitations > key)
    const setting = h.calls.slice(key, invitations)
    assert.ok(setting.some((call) => call.method === 'type' && call.args[0] === '11'))
    assert.ok(setting.some((call) => call.method === 'select' && call.args[0] === 'NUMERIC'))
    assert.ok(setting.some((call) => call.method === 'select' && call.args[0] === 'TENANT'))
    assert.equal(h.calls.filter((call) => call.method === 'should'
        && call.args[0] === 'have.length' && call.args[1] === 11).length, 2)
    assert.equal(h.calls.filter((call) => call.method === 'contains'
        && call.args[0] === 'nutzbar: 11 - bereits eingelöst: 0 - deaktiviert: 0').length, 2)
    assert.ok(h.calls.some((call) => call.method === 'get' && call.args[0] === 'tr[data-cy="usertoken.count.max"]'))
})

test('shared proposal helper explicitly configures anonymity and excludes admin voting', () => {
    const h = harness()
    h.helper.createProposal('http://fake.invalid', 'fake-meeting', 'fake-proposal', { anonymous: true, adminVoting: false })
    for (const [selector, action] of [['#isAnonymized', 'check'], ['#isAdminAllowedToVote', 'uncheck']]) {
        const index = h.calls.findIndex((call) => call.method === 'get' && call.args[0] === selector)
        assert.equal(h.calls[index + 1].method, action)
    }
    assert.ok(h.calls.some((call) => call.method === 'visit' && call.args[0] === 'http://fake.invalid/votings/proposals/add/fake-meeting'))
})

test('voting helper selects option values without interpolating punctuation into CSS', () => {
    const h = harness()
    h.helper.castVote('http://fake.invalid', 'fake-proposal', 'Comma, slash / backslash \\')
    assert.ok(h.calls.some((call) => call.method === 'get' && call.args[0] === 'input[type="radio"]'))
    assert.ok(h.calls.some((call) => call.method === 'filter' && typeof call.args[0] === 'function'))
    assert.ok(!h.calls.some((call) => call.method === 'get' && call.args[0].includes('[value=')))
})

test('direct voting posts form data without trying to open a blocked voting form', () => {
    const h = harness()
    h.helper.submitVoteDirectly('http://fake.invalid', 'fake-proposal', 'Comma, slash / backslash \\')
    assert.deepEqual(h.calls.map((call) => call.method), ['request'])
    const request = h.calls[0].args[0]
    assert.equal(request.method, 'POST')
    assert.equal(request.url, 'http://fake.invalid/votings/vote/dovote')
    assert.equal(request.form, true)
    assert.deepEqual({ ...request.body }, {
        voteProposalId: 'fake-proposal', selectedOptions: 'Comma, slash / backslash \\',
    })
    assert.notEqual(request.failOnStatusCode, false)
})

test('invitation statistics count usable, redeemed and disabled tokens separately', () => {
    const h = harness()
    h.helper.assertInvitationStats(49, 0, 1)
    assert.ok(h.calls.some((call) => call.method === 'should' && call.args[0] === 'have.length' && call.args[1] === 50))
    assert.ok(h.calls.some((call) => call.method === 'contains' && call.args[0] === 'nutzbar: 49 - bereits eingelöst: 0 - deaktiviert: 1'))
})

test('all VoteEasy tests load declared keys without environment access during registration', () => {
    const keys = [
        'app_url', 'tenant', 'regular_user', 'regular_pw', 'admin_user', 'admin_pw',
        'another_regular_user', 'another_regular_pw',
        'tenant_admin_user', 'tenant_admin_pw', 'tenant_admin_tenant', 'tenant_admin_tenant_name',
    ]
    const values = Object.fromEntries(keys.map((key) => [key, 'fake-' + key]))
    values.app_url = 'http://fake.invalid'
    values.regular_pw = 'fake{password}&equals=ü +'
    values.regular_user = 'fake-user+with&special=characters'
    values.tenant = 'Fake Tenant & Co'
    const h = harness(values)
    const specs = fs.readdirSync(path.join(output, 'cypress/e2e/voteeasy'))
    assert.equal(specs.length, 24)
    specs.forEach((spec) => h.load('cypress/e2e/voteeasy/' + spec))
    assert.equal(h.tests.length, 62)
    assert.equal(h.calls.length, 0)
    for (const registered of h.tests) {
        assert.ok(!Object.values(values).some((value) => registered.title.includes(value)))
        const before = h.calls.length
        registered.run()
        assert.equal(h.calls[before].method, 'env')
        assert.equal(h.calls[before].options.log, false)
        assert.equal(h.calls.length, before + 1)
        h.pending.shift()()
    }
    const parameterVisit = h.calls.find((call) => call.method === 'visit' && call.args[1]?.log === false)
    assert.ok(parameterVisit)
    const params = new URL(parameterVisit.args[0]).searchParams
    assert.equal(params.get('pp'), values.regular_pw)
    assert.equal(params.get('uu'), values.regular_user)
    assert.equal(params.get('tt'), values.tenant)
    assert.ok(!h.calls.some((call) => call.method === 'should' && call.args.includes(values.regular_pw)))
})
