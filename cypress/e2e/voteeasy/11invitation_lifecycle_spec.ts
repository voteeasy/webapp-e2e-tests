import { assertInvitationStats, cleanupTenantsAfterEach, createTestTenant, invitationToken, login, loginAsTenantAdmin, logout, registerToken, tenantAdminKeys, toggleTenant, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy invitation lifecycle', () => {
    let tenant: string | undefined
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])
    const password = 'invitationPassword'

    voteEasyIt('Update token statistics on redemption, deletion and organisation deactivation', [...tenantAdminKeys], (env) => {
        tenant = 'tokenLifecycle' + Date.now()
        const name = tenant
        // 1. Create a test organisation and generate its default token allocation.
        createTestTenant(env, name, password)
        invitationToken(env.app_url).then((token) => {
            assertInvitationStats(50, 0, 0)
            cy.get('head link[href$="/css/gatherings-print.css"]').should('have.attr', 'media', 'print')
            cy.get('.navbar .nav-item.active > .nav-link').should('have.length', 1)
                .and('have.id', 'navbarDropdownAdmin').and('have.css', 'font-weight', '600')
            cy.get('button[data-token]').first().click()
            cy.get('.tooltip.show').should('be.visible')
            cy.get('.tooltip.show .tooltip-inner').should('not.be.empty')
            cy.get('.tooltip.show').should('not.exist')
            // 2. Redeem one token and verify that usable and redeemed counts change.
            logout()
            registerToken(env.app_url, token, password)
            login(env.app_url, name, name + '-admin', password)
            cy.visit(env.app_url + '/settings/invitation/?lang=de')
            assertInvitationStats(49, 1, 0)
            cy.get('span[data-cy="tkn"]').filter((_, element) => element.textContent?.trim() !== token).first()
                .invoke('text').then((unused) => {
                    // 3. Delete an unused token and reject its later redemption.
                    cy.contains('tbody tr', unused.trim()).within(() => {
                        cy.get('button.btn-danger').click()
                        cy.get('.modal').should('be.visible')
                        cy.contains('button', 'Ja, sofort löschen').click()
                    })
                    assertInvitationStats(48, 1, 0)
                    logout()
                    registerToken(env.app_url, unused.trim(), password, 'failure')
                    registerToken(env.app_url, 'unknown-' + Date.now(), password, 'failure')

                    // 4. Tokens belonging to a deactivated organisation cannot be redeemed.
                    login(env.app_url, name, name + '-admin', password)
                    invitationToken(env.app_url).then((remaining) => {
                        logout()
                        loginAsTenantAdmin(env)
                        toggleTenant(env.app_url, name)
                        logout()
                        registerToken(env.app_url, remaining, password, 'failure')
                    })
                })
        })
        // 5. The shared cleanup removes only the test organisation.
    })

    voteEasyIt('Exclude disabled tokens from the usable token count', [...tenantAdminKeys], (env) => {
        tenant = 'disabledStats' + Date.now()
        // 1. Generate tokens and disable exactly one of them.
        createTestTenant(env, tenant, password)
        invitationToken(env.app_url).then((token) => {
            cy.contains('tbody tr', token).find('button.btn-outline-primary').click()
            // 2. Usable, redeemed and disabled counts partition the existing tokens.
            assertInvitationStats(49, 0, 1)
            logout()
        })
        // 3. Shared cleanup runs even if the statistics assertion fails.
    })

    voteEasyIt('Reject disabled tokens and allow reactivated tokens', [...tenantAdminKeys], (env) => {
        tenant = 'disabledToken' + Date.now()
        const name = tenant
        // 1. Disable one unused token and verify that the switch changes shape as well as colour.
        createTestTenant(env, name, password)
        invitationToken(env.app_url).then((token) => {
            const switchIcon = () => cy.contains('tbody tr', token).find('form[action*="/toggle/"] button i')
            switchIcon().should('have.class', 'fa-toggle-on').and('have.class', 'text-success')
            cy.contains('tbody tr', token).find('button.btn-outline-primary').click()
            switchIcon().should('have.class', 'fa-toggle-off').and('have.class', 'text-danger')
            logout()
            // 2. A disabled token must not create an account.
            registerToken(env.app_url, token, password, 'failure')
            // 3. Reactivation restores usability without creating extra tokens.
            login(env.app_url, name, name + '-admin', password)
            cy.visit(env.app_url + '/settings/invitation/?lang=de')
            cy.contains('tbody tr', token).find('button.btn-outline-primary').click()
            assertInvitationStats(50, 0, 0)
            switchIcon().should('have.class', 'fa-toggle-on').and('have.class', 'text-success')
            logout()
            registerToken(env.app_url, token, password)
        })
        // 4. The shared cleanup removes the organisation even after a failed assertion.
    })
})
