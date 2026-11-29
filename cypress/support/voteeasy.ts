export interface VoteEasyEnv {
    app_url: string
    tenant: string
    regular_user: string
    regular_pw: string
    admin_user: string
    admin_pw: string
    tenant_admin_user: string
    tenant_admin_pw: string
    tenant_admin_tenant: string
    tenant_admin_tenant_name: string
}

// Read only the values required by this test, not the entire secret configuration.
export function voteEasyIt<K extends keyof VoteEasyEnv>(
    title: string,
    keys: K[],
    test: (env: Pick<VoteEasyEnv, K>) => void,
): void {
    it(title, () => {
        cy.env<Pick<VoteEasyEnv, K>>(keys, { log: false }).then((env) => {
            keys.forEach((key) => {
                if (typeof env[key] !== 'string' || env[key].length === 0) {
                    throw new Error(`Missing or invalid VoteEasy configuration: ${key}. Set it in cypress.env.json or via CYPRESS_${key}.`)
                }
            })
            test(env)
        })
    })
}

export const UI_TIMEOUT = 15_000
const TENANT_CREATION_SETTLING_TIME = 5_000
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

export function logout(): void {
    cy.get('#logout').click()
    cy.get('#login', { timeout: UI_TIMEOUT }).should('be.visible')
}

export function loginAsTenantAdmin(env: TenantAdminEnv): void {
    login(env.app_url, env.tenant_admin_tenant, env.tenant_admin_user, env.tenant_admin_pw)
    cy.get('i[style="color:firebrick;"][class="fas fa-blind"]').should('exist')
}

export function login(appUrl: string, tenant: string, username: string, password: string, expected: 'success' | 'failure' = 'success'): void {
    cy.visit(appUrl + '?lang=de')
    cy.get('#organisation').type(tenant, { parseSpecialCharSequences: false }).should('have.value', tenant).click()
    cy.get('#username').type(username, { parseSpecialCharSequences: false }).should('have.value', username).click()
    typePassword('#password', password)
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
    // Allow newly created credentials to become available before any logout or login.
    cy.wait(TENANT_CREATION_SETTLING_TIME, { log: false })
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
        // Use the same settling period as organisation creation before a new login.
        cy.wait(2000, { log: false })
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
