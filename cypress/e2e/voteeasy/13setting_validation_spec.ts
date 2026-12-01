import { cleanupTenantsAfterEach, createTenant, login, loginAsTenantAdmin, logout, openTenantSettingForm, saveTenantSetting, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy setting validation and isolation', () => {
    let tenants: string[] = []
    cleanupTenantsAfterEach(() => tenants)

    voteEasyIt('Reject invalid typed values and keep equal keys independent across organisations', [...tenantAdminKeys], (env) => {
        const stamp = Date.now()
        tenants = ['settingA' + stamp, 'settingB' + stamp]
        const password = 'settingsPassword'
        const key = 'shared.setting.' + stamp
        // 1. Create two organisations without modifying existing records.
        loginAsTenantAdmin(env)
        tenants.forEach((name) => createTenant(env.app_url, name, password))
        // 2. Invalid UUID and out-of-range integer values must not be persisted.
        for (const invalid of [{ type: 'UUID', value: 'not-a-uuid' }, { type: 'NUMERIC', value: '2147483648' }]) {
            openTenantSettingForm(env.app_url, tenants[0])
            cy.get('#key').type(key)
            cy.get('#value').type(invalid.value)
            cy.get('#type').select(invalid.type)
            cy.get('#scope').select('TENANT')
            cy.get('input[type="submit"]').click()
            cy.url().should('include', '/tsettings/properties/add/')
            cy.get('.text-danger').should(($errors) => {
                expect($errors.text().trim().length, 'validation error shown').to.be.greaterThan(0)
            })
            cy.visit(env.app_url + '/settings/tenant/?lang=de')
            cy.get(`tr[data-cy="${tenants[0]}"] form[action*="/tsettings/properties/"]`)
                .not('[action*="/add/"]').find('button').click()
            cy.get(`tr[data-cy="${key}"]`).should('not.exist')
        }
        // 3. The same key is allowed in different organisations with different values.
        tenants.forEach((name, index) => {
            openTenantSettingForm(env.app_url, name)
            saveTenantSetting(env.app_url, key, String(index + 1), 'NUMERIC')
            cy.contains('Die Einstellung wurde erfolgreich angelegt.')
        })
        logout()
        // 4. Each organisation admin sees only its own value for that key.
        tenants.forEach((name, index) => {
            login(env.app_url, name, name + '-admin', password)
            cy.visit(env.app_url + '/tsettings/properties/?lang=de')
            cy.get(`tr[data-cy="${key}"] td`).eq(1).should('have.text', String(index + 1))
            logout()
        })
        // 5. The shared cleanup removes only these test organisations.
    })
})
