import { assertLoggedIn, cleanupTenantsAfterEach, login, logout, UI_TIMEOUT, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy SelfService registration', () => {
    let created: string[] = []
    beforeEach(() => { created = [] })
    cleanupTenantsAfterEach(() => created)

    const openForm = (appUrl: string) => cy.visit(appUrl + '/registerselfservice?lang=de')
    const submitOrganisation = (name: string) => {
        cy.get('#tenantname').type(name).should('have.value', name)
        cy.get('label[for="inlineRadio2"]').click()
        cy.get('#inlineRadio2').should('be.checked')
        cy.get('#register').click()
    }
    const assertCreated = () => {
        cy.url({ log: false, timeout: UI_TIMEOUT }).should((url) => {
            // The success URL contains generated credentials: assert only boolean results.
            expect(url.includes('/registerselfservice?regsuccess'), 'registration succeeded').to.eq(true)
            for (const key of ['initpw', 'initapw', 'inittenant', 'inittime']) {
                expect(new URL(url).searchParams.has(key), `contains ${key}`).to.eq(true)
            }
        })
    }

    voteEasyIt('can be called without auth', ['app_url'], (env) => {
        cy.viewport(1280, 900)
        openForm(env.app_url)
        cy.url().should('include', '/registerselfservice')
        cy.get('.public-form-content').should(($content) => {
            const { top, bottom, left, right } = $content[0].getBoundingClientRect()
            const viewport = $content[0].ownerDocument.defaultView!
            expect(top, 'space above self-service registration').to.be.at.least(40)
            expect((top + bottom) / 2, 'vertical centre').to.be.closeTo(viewport.innerHeight / 2, 2)
            expect((left + right) / 2, 'horizontal centre').to.be.closeTo(viewport.innerWidth / 2, 2)
        })
        cy.get('#tenantname').should(($input) => {
            expect($input[0].getBoundingClientRect().width, 'wide registration field').to.be.at.least(800)
        })
        for (const id of ['inlineRadio1', 'inlineRadio2', 'inlineRadio3']) {
            cy.get(`label[for="${id}"] i`).should('be.visible').and('have.css', 'font-size', '32px')
        }
    })

    voteEasyIt('can create a new organisation and log in through both generated links', ['app_url'], (env) => {
        const name = 'selfservice' + Date.now()
        created.push(name)
        openForm(env.app_url)
        submitOrganisation(name)
        assertCreated()
        for (const selector of ['#BARCODE', '#BARCODE-Admin']) {
            cy.get(selector).scrollIntoView().should('be.visible').and(($image) => {
                expect(($image[0] as HTMLImageElement).naturalWidth, 'QR code loaded').to.be.greaterThan(0)
            })
        }
        cy.url({ log: false }).then((successUrl) => {
            for (const admin of [false, true]) {
                cy.visit(successUrl, { log: false })
                // Keep navigation in the Cypress tab, but click the actual generated link.
                cy.get(admin ? '#BARCODE-Admin' : '#BARCODE').parent('a')
                    .invoke({ log: false }, 'removeAttr', 'target').click({ log: false })
                cy.get('#organisation').should('have.value', name)
                cy.get('#username').should('have.value', admin ? name + '-admin' : name)
                cy.get('#login').click()
                assertLoggedIn(env.app_url)
                cy.get('#adminmenu').should(admin ? 'exist' : 'not.exist')
                logout()
            }
        })
    })

    voteEasyIt('is unable to register an already existing org', ['app_url', 'tenant'], (env) => {
        openForm(env.app_url)
        submitOrganisation(env.tenant.toLowerCase())
        cy.url().should('include', '/registerselfservice?error')
        cy.get('.alert-primary').contains('Es konnte keine Registrierung durchgeführt werden. Bitte überprüfen Sie Ihre Eingaben.')
        cy.get('.alert-info').contains('Eine Organisation mit diesem Namen existiert schon - zu spät.')
    })

    voteEasyIt('is unable to submit without mandatory org name input', ['app_url'], (env) => {
        openForm(env.app_url)
        cy.get('#inlineRadio2').check()
        cy.get('#register').click()
        cy.get('#tenantname').should(($input) => {
            expect(($input[0] as HTMLInputElement).validity.valueMissing).to.eq(true)
        })
        cy.url().should('not.include', 'regsuccess')
    })

    voteEasyIt('is unable to submit without correct Captcha clicked', ['app_url'], (env) => {
        openForm(env.app_url)
        cy.get('#tenantname').type('CaptchaNotClickedCorrectly')
        cy.get('#inlineRadio3').check()
        cy.get('#register').click()
        cy.contains('Zur Zustimmung bitte das STERN-Symbol auswählen. Please choose the STAR symbol to continue.')
    })

    voteEasyIt('is unable to submit without any Captcha selected', ['app_url'], (env) => {
        openForm(env.app_url)
        cy.get('#tenantname').type('CaptchaNotClickedAtAll')
        cy.get('#register').click()
        cy.contains('Sie müssen zur kostenfreien Nutzung von VoteEasy den Nutzungs- und Datenschutzbestimmungen zustimmen.')
        cy.contains('Zur Zustimmung bitte das STERN-Symbol auswählen. Please choose the STAR symbol to continue.')
    })

    voteEasyIt('shows hint if logged in already and a new tenant is registered',
        ['app_url', 'tenant', 'regular_user', 'regular_pw'], (env) => {
        login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
        const name = 'dOrg' + Date.now()
        created.push(name)
        openForm(env.app_url)
        submitOrganisation(name)
        assertCreated()
        cy.get('#logoutHint').should('exist')
        cy.get('#show-creds').should('exist')
        cy.get('#show-creds-details').should('exist')
        cy.visit(env.app_url + '?lang=de')
        logout()
    })
})
