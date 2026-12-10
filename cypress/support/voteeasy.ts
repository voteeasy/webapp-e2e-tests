export interface VoteEasyEnv {
    app_url: string
    tenant: string
    regular_user: string
    regular_pw: string
    another_regular_user: string
    another_regular_pw: string
    admin_user: string
    admin_pw: string
    tenant_admin_user: string
    tenant_admin_pw: string
    tenant_admin_tenant: string
    tenant_admin_tenant_name: string
}

// Read only the values required by this test, not the entire secret configuration.
export function voteEasyIt<K extends Extract<keyof VoteEasyEnv, string>>(
    title: string,
    keys: K[],
    test: (env: Pick<VoteEasyEnv, K>) => void,
): void {
    it(title, () => {
        cy.env<any>(keys, { log: false }).then((env) => {
            keys.forEach((key) => {
                if (typeof env[key] !== 'string' || env[key].length === 0) {
                    throw new Error(`Missing or invalid VoteEasy configuration: ${key}. Set it in cypress.env.json or via CYPRESS_${key}.`)
                }
            })
            test(env as Pick<VoteEasyEnv, K>)
        })
    })
}

export const UI_TIMEOUT = 5_000
export type TenantAdminEnv = Pick<VoteEasyEnv, 'app_url' | 'tenant_admin_tenant' | 'tenant_admin_user' | 'tenant_admin_pw'>

export function typePassword(selector: string, password: string): void {
    cy.get(selector, { log: false }).clear({ log: false })
    // Re-query after clearing: form scripts may replace or update the input.
    cy.get(selector, { log: false }).type(password, { log: false, parseSpecialCharSequences: false })
    cy.get(selector, { log: false }).should(($input) => {
        // Compare booleans so a failed assertion never prints the password.
        expect($input.val() === password, 'password field contains the intended value').to.eq(true)
    })
}

export function assertLoggedIn(appUrl: string): void {
    cy.location('pathname', { timeout: UI_TIMEOUT }).should('eq', new URL(appUrl.replace(/\/$/, '') + '/').pathname)
    cy.get('#logout', { timeout: UI_TIMEOUT }).should('be.visible')
}

// The custom three-part login filter must save its SecurityContext in the HTTP session.
// A successful redirect alone does not prove that subsequent requests are authenticated.
export function assertSessionPersists(appUrl: string): void {
    cy.visit(appUrl + '/gatherings/?lang=de')
    cy.get('#logout', { timeout: UI_TIMEOUT }).should('be.visible')
    cy.reload()
    cy.get('#logout', { timeout: UI_TIMEOUT }).should('be.visible')
    cy.request({ url: appUrl + '/gatherings/?lang=de', followRedirect: false, failOnStatusCode: false })
        .its('status').should('eq', 200)
}

export function assertAnonymousAccess(appUrl: string): void {
    // Do not follow redirects: otherwise a login page returning 200 could mask lost access control.
    cy.request({ url: appUrl + '/gatherings/', followRedirect: false, failOnStatusCode: false })
        .then((response) => {
            expect(response.status, 'anonymous request redirects to login').to.eq(302)
            const target = new URL(String(response.headers.location), appUrl)
            expect(target.origin).to.eq(new URL(appUrl).origin)
            expect(target.pathname).to.eq(new URL(appUrl.replace(/\/$/, '') + '/login').pathname)
        })
}

export function logout(): void {
    cy.get('#logout').click()
    cy.get('#login', { timeout: UI_TIMEOUT }).should('be.visible')
}

export function loginAsTenantAdmin(env: TenantAdminEnv): void {
    login(env.app_url, env.tenant_admin_tenant, env.tenant_admin_user, env.tenant_admin_pw)
    cy.get('i[style="color:firebrick;"][class="fas fa-blind"]').should('exist')
}

export function login(appUrl: string, tenant: string, username: string, password: string,
    expected: 'success' | 'failure' = 'success', rememberMe = false): void {
    cy.visit(appUrl + '?lang=de')
    cy.get('#organisation').type(tenant, { parseSpecialCharSequences: false }).should('have.value', tenant).click()
    cy.get('#username').type(username, { parseSpecialCharSequences: false }).should('have.value', username).click()
    typePassword('#password', password)
    cy.get('#remember-me')[rememberMe ? 'check' : 'uncheck']()
    cy.get('#login').click()
    if (expected === 'failure') {
        cy.url().should('include', '/login?error')
        cy.contains('Invalide Zugangsdaten').should('be.visible')
    } else {
        assertLoggedIn(appUrl)
    }
}

export function tenantRow(name: string): Cypress.Chainable<JQuery<HTMLElement>> {
    return cy.get(`tr[data-cy="${name}"]`, { timeout: UI_TIMEOUT })
}

export function createTenant(appUrl: string, name: string, password: string): void {
    cy.visit(appUrl + '/settings/tenant/?lang=de')
    cy.contains('Organisationen verwalten')
    cy.get('a[href*="/settings/tenant/add"]').click()
    cy.contains('Neue Organisation anlegen')
    cy.get('#name').type(name).should('have.value', name)
    typePassword('#password', password)
    cy.intercept('POST', '**/settings/tenant/add*').as('createTenant')
    cy.get('input[type="submit"]').click()
    cy.wait('@createTenant', { timeout: UI_TIMEOUT })
    cy.contains('Die neue Organisation mit Adminnutzer wurde erfolgreich initialisiert.', { timeout: UI_TIMEOUT })
    tenantRow(name).should('be.visible')
}

export function deleteTenant(appUrl: string, name: string): void {
    cy.visit(appUrl + '/settings/tenant/?lang=de')
    tenantRow(name).within(() => {
        cy.get('button.btn-outline-danger').click()
        cy.get('.modal').should('be.visible')
        cy.contains('button', 'Ja, sofort löschen').click()
    })
    cy.contains('Die Organisation wurde unwiderbringlich entfernt.', { timeout: UI_TIMEOUT })
    tenantRow(name).should('not.exist')
}

export type SettingType = 'UUID' | 'NUMERIC' | 'ALPHANUMERIC'

export function openTenantSettingForm(appUrl: string, tenantName: string): void {
    cy.visit(appUrl + '/settings/tenant/?lang=de')
    tenantRow(tenantName).within(() => {
        cy.contains('button', 'Neue Einstellung').click()
    })
    cy.url().should('include', '/tsettings/properties/add/')
    cy.get('input[name="tenantName"]').should('have.value', tenantName)
}

export function saveTenantSetting(appUrl: string, key: string, value: string, type: SettingType): void {
    cy.get('#key').type(key).should('have.value', key)
    cy.get('#value').type(value).should('have.value', value)
    cy.get('#type').select(type)
    cy.get('#scope').select('TENANT')
    cy.get('input[type="submit"]').should('have.value', 'Einstellung abspeichern').click()
    cy.url().should('include', appUrl).and('include', '/settings/tenant/')
}

export function toggleTenant(appUrl: string, name: string): void {
    cy.visit(appUrl + '/settings/tenant/?lang=de')
    tenantRow(name).find('button[data-cy="toggle"]').click()
}

export const tenantAdminKeys = ['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw'] as const

export function createTestTenant(env: TenantAdminEnv, name: string, password: string): void {
    loginAsTenantAdmin(env)
    createTenant(env.app_url, name, password)
    logout()
    login(env.app_url, name, name + '-admin', password)
}

export function createMeeting(appUrl: string, title: string): Cypress.Chainable<string> {
    cy.visit(appUrl + '/gatherings/new')
    cy.get('#name').type(title)
    cy.get('#newGathering').click()
    return cy.contains('tbody tr', title).find('a[href*="/votings/proposals/add/"]')
        .invoke('attr', 'href').then((href) => new URL(href!, appUrl).pathname.split('/').pop()!)
}

export function createProposal(appUrl: string, meetingId: string, title: string,
    options: { anonymous?: boolean; adminVoting?: boolean } = {}): Cypress.Chainable<string> {
    cy.visit(appUrl + '/votings/proposals/add/' + meetingId)
    cy.get('#name').type(title)
    cy.get('#isAnonymized')[options.anonymous ? 'check' : 'uncheck']()
    cy.get('#isAdminAllowedToVote')[options.adminVoting === false ? 'uncheck' : 'check']()
    ;['Ja', 'Nein', 'Enthaltung'].forEach((value, index) => cy.get(`input[id="options[${index}]"]`).type(value))
    cy.get('input[type="submit"]').click()
    cy.contains('Beschlussvorschlag wurde angelegt.')
    cy.visit(appUrl + '/votings/proposals/' + meetingId)
    return cy.get(`tr[data-cy="${title}"] [data-cy="proposal-id"]`).invoke('text').then((id) => id.trim())
}

export function joinMeeting(appUrl: string, meetingId: string): void {
    cy.visit(appUrl + '/gatherings/?lang=de')
    cy.get(`form[action$="/participation/participate/${meetingId}"] button`).click()
    cy.contains('Sie nehmen jetzt am Meeting teil.')
}

export function castVote(appUrl: string, proposalId: string, option: string): void {
    cy.visit(appUrl + '/votings/vote/' + proposalId)
    cy.get('input[type="radio"]').filter((_, input) => input.getAttribute('value') === option)
        .should('have.length', 1).check()
    cy.get('input[type="submit"]').click()
}

// Bypass the GET form deliberately to exercise stale or manipulated submissions.
export function submitVoteDirectly(appUrl: string, proposalId: string, option: string): Cypress.Chainable<Cypress.Response<string>> {
    return cy.request<string>({
        method: 'POST', url: appUrl + '/votings/vote/dovote', form: true,
        body: { voteProposalId: proposalId, selectedOptions: option },
    })
}

export function assertInvitationStats(usable: number, redeemed: number, disabled: number): void {
    cy.get('span[data-cy="tkn"]').should('have.length', usable + redeemed + disabled)
    cy.contains(`nutzbar: ${usable} - bereits eingelöst: ${redeemed} - deaktiviert: ${disabled}`).should('be.visible')
}

export function invitationToken(appUrl: string): Cypress.Chainable<string> {
    cy.visit(appUrl + '/settings/invitation/?lang=de')
    return cy.get('span[data-cy="tkn"]').first().invoke('text').then((text) => text.trim())
}

export function registerToken(appUrl: string, token: string, password: string, expected: 'success' | 'failure' = 'success'): void {
    cy.visit(appUrl + '/register?lang=de')
    cy.get('#token').type(token).should('have.value', token)
    typePassword('#password', password)
    typePassword('#passwordAgain', password)
    cy.get('#passwordAgain').blur()
    cy.get('#register').should('not.be.disabled').click()
    if (expected === 'success') {
        cy.contains('Dein Benutzerzugang wurde erfolgreich angelegt.', { timeout: UI_TIMEOUT }).should('be.visible')
    } else {
        cy.contains('Der Benutzername ist ungültig oder wurde bereits eingelöst.').should('be.visible')
        cy.contains('Es konnte keine Registrierung durchgeführt werden. Bitte überprüfen Sie Ihre Eingaben').should('be.visible')
    }
}

// Run even after a failed assertion; never remove organisations belonging to other runs.
export function cleanupTenantsAfterEach(names: () => string[]): void {
    afterEach(() => {
        const created = names()
        if (!created.length) return
        cy.env<TenantAdminEnv>(['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw'], { log: false }).then((env) => {
            cy.clearCookies()
            loginAsTenantAdmin(env)
            created.forEach((name) => {
                cy.visit(env.app_url + '/settings/tenant/?lang=de')
                cy.get('body').then(($body) => {
                    if ($body.find(`tr[data-cy="${name}"]`).length) deleteTenant(env.app_url, name)
                })
            })
            logout()
        })
    })
}
