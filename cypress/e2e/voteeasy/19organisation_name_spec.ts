import { cleanupTenantsAfterEach, createTenant, login, loginAsTenantAdmin, logout, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy organisation name validation', () => {
    let tenants: string[] = []
    beforeEach(() => { tenants = [] })
    cleanupTenantsAfterEach(() => tenants)

    voteEasyIt('Accept a 90-character name with spaces and reject case-insensitive duplicates', [...tenantAdminKeys], (env) => {
        const name = ('Name with spaces ' + Date.now()).padEnd(90, 'x')
        tenants.push(name, name.toUpperCase())
        loginAsTenantAdmin(env)
        createTenant(env.app_url, name, 'namePassword')
        cy.request({ method: 'POST', url: env.app_url + '/settings/tenant/add', form: true, log: false,
            body: { name: name.toUpperCase(), adminPassword: 'namePassword' },
        }).then((response) => {
            expect(response.body.includes('text-danger'), 'duplicate name rejected').to.eq(true)
        })
        cy.visit(env.app_url + '/settings/tenant/?lang=de')
        cy.get(`tr[data-cy="${name}"]`).should('have.length', 1)
        cy.get(`tr[data-cy="${name.toUpperCase()}"]`).should('not.exist')
        logout()
        login(env.app_url, name, name + '-admin', 'namePassword')
        logout()
    })

    voteEasyIt('Reject empty, too short and too long organisation names without storing them', [...tenantAdminKeys], (env) => {
        const tooLong = ('tooLong' + Date.now()).padEnd(91, 'x')
        tenants.push(tooLong)
        loginAsTenantAdmin(env)
        cy.visit(env.app_url + '/settings/tenant/?lang=de')
        cy.get('tbody').then(($table) => {
            // If validation regresses, clean up newly inserted invalid names without touching existing tenants.
            for (const name of ['', 'ab']) {
                if (!$table.find(`tr[data-cy="${name}"]`).length) tenants.push(name)
            }
        })
        for (const name of ['', 'ab', tooLong]) {
            cy.request({ method: 'POST', url: env.app_url + '/settings/tenant/add', form: true, log: false,
                body: { name, adminPassword: 'namePassword' },
            }).then((response) => {
                expect(response.body.includes('text-danger'), 'invalid name rejected').to.eq(true)
            })
        }
        cy.visit(env.app_url + '/settings/tenant/?lang=de')
        cy.get(`tr[data-cy="${tooLong}"]`).should('not.exist')
        logout()
    })
})
