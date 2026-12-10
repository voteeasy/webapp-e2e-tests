import { login, logout, VoteEasyEnv, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy Gathering+VoteProposal+Vote workflow as admin user', () => {
    let createdGathering: string | undefined
    afterEach(() => {
        if (!createdGathering) return
        const name = createdGathering
        cy.env<Pick<VoteEasyEnv, 'app_url' | 'tenant' | 'admin_user' | 'admin_pw'>>(
            ['app_url', 'tenant', 'admin_user', 'admin_pw'], { log: false },
        ).then((env) => {
            cy.clearCookies()
            login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
            cy.visit(env.app_url + '/gatherings/?lang=de')
            cy.get('body').then(($body) => {
                if ($body.find('tbody tr').toArray().some((row) => row.textContent?.includes(name))) {
                    cy.contains('tbody tr', name).find('form[action*="/gatherings/delete/"] button').click()
                    cy.contains('tbody tr', name).should('not.exist')
                }
            })
            logout()
        })
    })

    voteEasyIt('Perform gathering and voting workflow as admin user',
        ['app_url', 'tenant', 'admin_user', 'admin_pw'], (env) => {
        const gatheringTitle = `E2E ${Date.now()} – Sitzung, Budget / Planung \\ Rückfragen & <Ausblick> "A"`
        const voteProposalName = 'VP1' + Date.now()
        const agendaItem = 'Top 1, Finanzbericht / Budget \\ Rückfragen & Ausblick'
        const abstention = `Enthaltung, offen / Rückfrage \\ & <später> "ja" 'nein'`
        createdGathering = gatheringTitle
        const gatheringRow = () => cy.contains('tbody tr', gatheringTitle)
        const proposalRow = () => cy.get(`tr[data-cy="${voteProposalName}"]`)
        const assertPrintStylesheet = () => cy.get('head link[href$="/css/gatherings-print.css"]')
            .should('have.attr', 'media', 'print')

        // 1. Login as admin user
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        cy.url().should('contain', '/?lang=de')

        // 2. Create a gathering specific to this run.
        cy.visit(env.app_url + '/gatherings/?lang=de')
        assertPrintStylesheet()
        cy.request(env.app_url + '/css/gatherings-print.css').its('body').should('match', /@page\s*\{[^}]*size:\s*A4 landscape/i)
        cy.get('a[href*="gatherings/new"]').click()
        cy.url().should('eq', env.app_url + '/gatherings/new')
        cy.get('#name').type(gatheringTitle).should('have.value', gatheringTitle).click()
        cy.get('#newGathering').click()
        cy.url().should('contain', env.app_url)
        cy.url().should('contain', '/gatherings/')

        // 3. Add VoteProposal to created gathering
        // Issue #30: preserve punctuation in the meeting name, agenda item and voting option.
        gatheringRow().find('a[href*="/votings/proposals/add/"]').click()
        cy.url().should('include', '/votings/proposals/add/')
        for (const [id, checked] of [['isAnonymized', false], ['isAdminAllowedToVote', true]] as const) {
            const checkbox = `#${id}`
            const label = `label[for="${id}"]`
            cy.get(checkbox).should('be.visible').and('have.class', 'form-check-input')
                .and(checked ? 'be.checked' : 'not.be.checked')
            cy.get(label).click()
            cy.get(checkbox).should(checked ? 'not.be.checked' : 'be.checked')
            cy.get(label).click()
            cy.get(checkbox).should(checked ? 'be.checked' : 'not.be.checked')
        }
        cy.get('#itemofagenda').type(agendaItem).should('have.value', agendaItem).click()
        cy.get('#name').type(voteProposalName).should('have.value', voteProposalName).click()
        cy.get('input[id="options[0]"]').type('J').should('have.value', 'J').click()
        cy.get('input[id="options[1]"]').type('N').should('have.value', 'N').click()
        cy.get('input[id="options[2]"]').type(abstention).should('have.value', abstention).click()
        cy.get('form input[type="submit"]').click()
        cy.url().should('include', '/gatherings/participate/')
        cy.contains('Beschlussvorschlag wurde angelegt.')
        cy.contains('li', agendaItem + ': ' + voteProposalName)
        assertPrintStylesheet()

        // 4. Show voting options
        cy.contains('h1', gatheringTitle)
        cy.get('a.btn-primary[href*="/votings/proposals/"]').click()
        proposalRow().within(() => {
            cy.contains('li', 'J')
            cy.contains('li', 'N')
            cy.get('td').eq(0).should('have.text', agendaItem + ': ' + voteProposalName)
            cy.contains('li', abstention).should('have.text', abstention)
        })
        cy.url().should('include', '/votings/proposals/')
        assertPrintStylesheet()
        cy.get('.navbar .nav-item.active > .nav-link').should('have.length', 1)
            .and('have.css', 'font-weight', '600')
        cy.get('.navbar .nav-item.active > .nav-link').should('have.attr', 'href').and('match', /\/gatherings\/$/)
        cy.then(() => {
            const originalWidth = Cypress.config('viewportWidth')
            const originalHeight = Cypress.config('viewportHeight')
            for (const width of [768, 820, 992]) {
                cy.viewport(width, 900)
                cy.get('body > .container > h1').should(($heading) => {
                    const heading = $heading[0]
                    const nav = heading.ownerDocument.querySelector('body > nav.navbar')!
                    expect(heading.getBoundingClientRect().top, `heading below navigation at ${width}px`)
                        .to.be.greaterThan(nav.getBoundingClientRect().bottom)
                })
            }
            cy.viewport(originalWidth, originalHeight)
        })

        // 5. Start vote
        proposalRow().contains('Beende Abstimmung').should('not.exist')
        // The commands column can be clipped by the responsive table.
        proposalRow().find('a[href*="/votings/proposals/startVoting/"]').click({ force: true })
        cy.contains('Die Abstimmung hat begonnen')

        // 6. Voting requires participation
        proposalRow().find('a[href*="/votings/vote/"]').click()
        cy.contains('Bevor abgestimmt werden kann, muss einem Meeting beigetreten werden.')
        cy.url().should('include', '/gatherings/')

        // 7. Participate and vote
        gatheringRow().find('form[action*="/participation/participate/"] button').click()
        cy.contains('Sie nehmen jetzt am Meeting teil.')
        cy.url().should('include', '/gatherings/participate/')
        cy.contains('h1', gatheringTitle)
        cy.get('a.btn-primary[href*="/votings/proposals/"]').click()
        cy.url().should('include', '/votings/proposals/')
        proposalRow().find('a[href*="/votings/vote/"]').click()
        cy.url().should('include', '/votings/vote/')
        cy.contains('h3', voteProposalName)

        // 8. Browser validation prevents an empty vote
        cy.get('form input[type="submit"]').click()
        cy.log('Verifying browser validation prevents empty submit')
        cy.get('input:invalid').should('have.length', 3)
        cy.url().should('include', '/votings/vote/')
        cy.get('input[type="radio"]').filter((_, input) => input.getAttribute('value') === abstention)
            .should('have.length', 1).check()
        cy.get('form input[type="submit"]').click()
        cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
        cy.url().should('include', '/votings/proposals/')

        // 9. End vote and show results
        proposalRow().find('a[href*="/votings/proposals/endVoting/"]').click({ force: true })
        cy.contains('Die Abstimmung wurde beendet')
        proposalRow().find('a[href*="/votes/proposal/"]').click()
        cy.url().should('include', '/votes/proposal/')
        assertPrintStylesheet()
        cy.contains('h2', 'Abgegebene Stimmen für ' + voteProposalName)
        cy.contains('tbody tr', gatheringTitle).contains('li', abstention).should('have.text', abstention)
        cy.get('a[class^="nav-link"][href*="/votes/"]').click()
        cy.url().should('include', '/votes/')
        cy.get('.navbar .nav-item.active > .nav-link').should('have.length', 1)
            .and('have.css', 'font-weight', '600')
        cy.get('.navbar .nav-item.active > .nav-link').should('have.attr', 'href').and('match', /\/votes\/$/)
        cy.contains('tbody tr', voteProposalName).within(() => {
            cy.contains(gatheringTitle)
            cy.contains('li', abstention).should('have.text', abstention)
        })

        // 10. Remove gathering and logout
        cy.visit(env.app_url + '/gatherings/?lang=de')
        gatheringRow().find('form[action*="/gatherings/delete/"] button').click()
        gatheringRow().should('not.exist')
        logout()
    })
})
