import { assertLoggedIn, cleanupTenantsAfterEach, logout, UI_TIMEOUT, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy self-service credentials', () => {
    let tenant: string | undefined
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])

    voteEasyIt('Display generated credentials unchanged and use both login links', ['app_url'], (env) => {
        tenant = 'selfserviceLogin' + Date.now()
        const name = tenant
        // 1. Register a separate organisation and obtain its generated credentials.
        cy.visit(env.app_url + '/registerselfservice?lang=de')
        cy.get('#tenantname').type(name)
        cy.get('#inlineRadio2').check()
        cy.get('#register').click()
        cy.url({ log: false, timeout: UI_TIMEOUT }).should((url) => {
            expect(new URL(url).searchParams.has('initapw'), 'registration succeeded').to.eq(true)
        }).then((url) => {
            const params = new URL(url).searchParams
            const regularPassword = params.get('initpw')!
            const adminPassword = params.get('initapw')!
            // 2. Passwords in the visible table must equal the original generated values.
            cy.contains('table tbody tr', 'Nutzerzugang', { log: false }).find('td').eq(3).should(($cell) => {
                expect($cell.text().trim() === regularPassword, 'regular password displayed unchanged').to.eq(true)
            })
            cy.contains('table tbody tr', 'Administratorenzugang', { log: false }).find('td').eq(3).should(($cell) => {
                expect($cell.text().trim() === adminPassword, 'admin password displayed unchanged').to.eq(true)
            })
            const credentials = [
                { image: '#BARCODE', username: name, password: regularPassword, admin: false },
                { image: '#BARCODE-Admin', username: name + '-admin', password: adminPassword, admin: true },
            ]
            // 3. Exercise each real login link, including URL encoding and prefilling.
            credentials.forEach((account) => {
                cy.visit(url, { log: false })
                cy.get(account.image).parent('a').invoke({ log: false }, 'attr', 'href').then((href) => {
                    cy.visit(new URL(href!, env.app_url).toString(), { log: false })
                    cy.get('#organisation').should('have.value', name)
                    cy.get('#username').should('have.value', account.username)
                    cy.get('#password', { log: false }).should(($input) => {
                        expect($input.val() === account.password, 'password prefilled unchanged').to.eq(true)
                    })
                    cy.get('#login').click()
                    assertLoggedIn(env.app_url)
                    // 4. Regular users and organisation admins have distinct permissions.
                    cy.get('#adminmenu').should(account.admin ? 'exist' : 'not.exist')
                    cy.get('i.fas.fa-blind[style="color:firebrick;"]').should('not.exist')
                    cy.request({ url: env.app_url + '/settings/tenant/', failOnStatusCode: false })
                        .its('status').should('eq', 403)
                    logout()
                })
            })
        })
        // 5. The shared cleanup removes the self-service organisation.
    })
})
