import { assertLoggedIn, cleanupTenantsAfterEach, logout, UI_TIMEOUT, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy self-service credentials', () => {
    let tenant: string | undefined
    // The shared cleanup needs the expanded navigation even after a mobile assertion fails.
    afterEach(() => { cy.viewport(1280, 900) })
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])

    voteEasyIt('Display generated credentials unchanged and use both login links', ['app_url'], (env) => {
        tenant = 'selfserviceLogin' + Date.now()
        const name = tenant
        // 1. Register a separate organisation and inspect the success page on a narrow screen.
        cy.viewport(320, 812)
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
            // 2. Both QR codes fit without horizontal scrolling and passwords are shown unchanged.
            cy.get('#show-creds-details section', { log: false }).should(($cards) => {
                expect($cards.length).to.eq(2)
                const [adminCard, userCard] = $cards.toArray()
                expect(userCard.getBoundingClientRect().top).to.be.greaterThan(adminCard.getBoundingClientRect().bottom)
                const page = adminCard.ownerDocument.documentElement
                expect(page.scrollWidth, 'no horizontal overflow').to.eq(page.clientWidth)
            })
            cy.get('[data-cy="user-credentials"] [data-cy="initial-password"]', { log: false }).should(($cell) => {
                expect($cell.text().trim() === regularPassword, 'regular password displayed unchanged').to.eq(true)
            })
            cy.get('[data-cy="admin-credentials"] [data-cy="initial-password"]', { log: false }).should(($cell) => {
                expect($cell.text().trim() === adminPassword, 'admin password displayed unchanged').to.eq(true)
            })
            const credentials = [
                { image: '#BARCODE', username: name, password: regularPassword, admin: false },
                { image: '#BARCODE-Admin', username: name + '-admin', password: adminPassword, admin: true },
            ]
            // 3. Exercise each real login link, including URL encoding and prefilling.
            credentials.forEach((account) => {
                cy.viewport(320, 812)
                cy.visit(url, { log: false })
                cy.get<HTMLImageElement>(account.image, { log: false }).should(($image) => {
                    const image = $image[0]
                    expect(image.naturalWidth, 'QR code is loaded').to.be.greaterThan(0)
                    const { width, left, right } = image.getBoundingClientRect()
                    expect(width, 'QR code is large enough on mobile').to.be.at.least(160)
                    expect(left).to.be.at.least(0)
                    expect(right).to.be.at.most(320)
                })
                cy.get(account.image, { log: false }).parent('a').invoke({ log: false }, 'attr', 'href').then((href) => {
                    // The logged-in checks use the expanded desktop navigation.
                    cy.viewport(1280, 900)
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
