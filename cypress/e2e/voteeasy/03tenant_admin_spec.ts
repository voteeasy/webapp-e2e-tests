import { cleanupTenantsAfterEach, createTenant, deleteTenant, invitationToken, login, loginAsTenantAdmin, logout, registerToken, toggleTenant, typePassword, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy Tenant administration workflow as tenant admin user', () => {
    let createdTenant: string | undefined
    cleanupTenantsAfterEach(() => createdTenant ? [createdTenant] : [])

    voteEasyIt('Perform tenant administration workflow as tenant admin user',
        ['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw', 'tenant_admin_tenant_name'], (env) => {
        const tenantPw = 'enemenepopel'
        const tenantName = 'tadmin' + Date.now()
        const newPassword = (tenantPw + tenantPw).slice(0, 18)
        createdTenant = tenantName

        // 1. Login as superadmin.
        loginAsTenantAdmin(env)

        // 2. Create a separate organisation.
        createTenant(env.app_url, tenantName, tenantPw)
        logout()

        // 3. Login as the newly created organisation's admin.
        login(env.app_url, tenantName, tenantName + '-admin', tenantPw)

        // 4. Change the display name and verify the new password in a fresh session.
        cy.visit(env.app_url + '/settings/changeName?lang=de')
        cy.contains('Ändere Deinen Anzeigenamen')
        cy.get('#name').clear().type('tenantName')
        cy.get('input[type="submit"]').click()
        cy.contains('Ihr Benutzername wurde angepasst.')
        cy.visit(env.app_url + '?lang=de')
        cy.contains('Eingeloggt als: ' + tenantName + '-admin / tenantName')
        cy.visit(env.app_url + '/settings/changePassword?lang=de')
        cy.contains('Passwort ändern')
        typePassword('#password', newPassword)
        typePassword('#passwordAgain', newPassword)
        cy.get('#passwordAgain').blur()
        cy.get('input[type="submit"]').click()
        cy.contains('Sie haben Ihr Passwort erfolgreich verändert und können dies beim nächsten Login verwenden.')
        logout()
        login(env.app_url, tenantName, tenantName + '-admin', newPassword)
        cy.contains('Eingeloggt als: ' + tenantName + '-admin / tenantName').should('be.visible')

        // The old password must no longer authenticate after the change.
        logout()
        login(env.app_url, tenantName, tenantName + '-admin', tenantPw, 'failure')
        login(env.app_url, tenantName, tenantName + '-admin', newPassword)

        // 5. Generate an invitation, redeem once, reject reuse and verify user login.
        invitationToken(env.app_url).then((token) => {
            logout()
            registerToken(env.app_url, token, tenantPw)
            registerToken(env.app_url, token, tenantPw, 'failure')
            login(env.app_url, tenantName, token, tenantPw)
            cy.contains('Eingeloggt als: ' + token + ' / n/a')
            logout()
        })

        // 6. Deactivate only the organisation created by this test.
        loginAsTenantAdmin(env)
        toggleTenant(env.app_url, tenantName)
        cy.contains('Die Organisation wurde deaktiviert.')

        // 7. Verify that the configured master organisation is protected.
        toggleTenant(env.app_url, env.tenant_admin_tenant_name)
        cy.contains('Diese Organisation ist geschützt. Operation nicht erlaubt.')

        // 8. Reject login to the deactivated organisation with its valid new password.
        logout()
        login(env.app_url, tenantName, tenantName + '-admin', newPassword, 'failure')

        // 9. Remove only the organisation created by this test.
        loginAsTenantAdmin(env)
        deleteTenant(env.app_url, tenantName)

        // 10. Verify that the removed organisation is absent from the overdue list.
        // Other runs may have left overdue organisations; only this tenant must be absent.
        cy.visit(env.app_url + '/settings/tenant/overdue?lang=de')
        cy.get(`tr[data-cy="${tenantName}"]`).should('not.exist')
        logout()
    })
})
