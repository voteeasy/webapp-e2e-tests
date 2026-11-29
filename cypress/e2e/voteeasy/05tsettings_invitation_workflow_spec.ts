import { cleanupTenantsAfterEach, createTenant, deleteTenant, login, loginAsTenantAdmin, logout, openTenantSettingForm, saveTenantSetting, UI_TIMEOUT, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy invitation settings', () => {
    let createdTenant: string | undefined
    cleanupTenantsAfterEach(() => createdTenant ? [createdTenant] : [])

    voteEasyIt('Create a tenant with a configured invitation token limit and verify its tokens',
        ['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw'], (env) => {
        const tenantName = 'setinvit' + Date.now()
        const tenantPassword = 'anewpasswordissecure'
        const invitationKey = 'usertoken.count.max'
        const invitationCount = 11
        createdTenant = tenantName

        // 1. login as superadmin
        loginAsTenantAdmin(env)

        // 2. create a new tenant
        createTenant(env.app_url, tenantName, tenantPassword)

        // 3. set usertoken.count.max = 11 for the freshly created tenant
        openTenantSettingForm(env.app_url, tenantName)
        saveTenantSetting(env.app_url, invitationKey, String(invitationCount), 'NUMERIC')
        cy.contains('Die Einstellung wurde erfolgreich angelegt.', { timeout: UI_TIMEOUT }).should('be.visible')

        // 4. logout and login as the new tenant's admin
        logout()
        login(env.app_url, tenantName, tenantName + '-admin', tenantPassword)
        cy.contains('Eingeloggt als: ' + tenantName + '-admin / ' + tenantName).should('be.visible')

        // 5. go to invitation area (/settings/invitation/)
            // and make sure only 11 tokens are created (with status popup Neue Benutzernamen wurden angelegt.)
            // and verify that nutzbar: 11 - bereits eingelöst: 0 - deaktiviert: 0 is visible
        cy.visit(env.app_url + '/settings/invitation/?lang=de')
        cy.contains('Neue Benutzernamen wurden angelegt.', { timeout: UI_TIMEOUT }).should('be.visible')
        cy.get('span[data-cy="tkn"]').should('have.length', invitationCount)
        cy.contains(`nutzbar: ${invitationCount} - bereits eingelöst: 0 - deaktiviert: 0`).should('be.visible')
        cy.get('span[data-cy="tkn"]').should(($tokens) => {
            const tokens = $tokens.toArray().map((token) => token.textContent?.trim())
            expect(new Set(tokens).size, 'unique invitation tokens').to.eq(invitationCount)
        })

        // Reopening the page must not generate tokens beyond the configured limit.
        cy.visit(env.app_url + '/settings/invitation/?lang=de')
        cy.contains('Neue Benutzernamen wurden angelegt.').should('not.exist')
        cy.get('span[data-cy="tkn"]').should('have.length', invitationCount)
        cy.contains(`nutzbar: ${invitationCount} - bereits eingelöst: 0 - deaktiviert: 0`).should('be.visible')

        // 6. visit tsettings/properties/ and ensure that usertoken.count.max = 11 is visible
        cy.visit(env.app_url + '/tsettings/properties/?lang=de')
        cy.contains('h1', 'Organisationseinstellungen').should('be.visible')
        cy.get(`tr[data-cy="${invitationKey}"]`).within(() => {
            cy.get('td').eq(0).should('have.text', invitationKey)
            cy.get('td').eq(1).should('have.text', String(invitationCount))
            cy.get('td').eq(2).should('have.text', 'organisationsweit')
            cy.get('td').eq(3).should('have.text', 'numerisch')
        })

        // 7. Logout and remove the newly created tenant as superadmin
        logout()
        loginAsTenantAdmin(env)
        deleteTenant(env.app_url, tenantName)
        logout()
    })
})
