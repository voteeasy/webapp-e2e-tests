import { castVote, cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, invitationToken, joinMeeting, login, logout, registerToken, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy participation history and result privacy', () => {
    let tenant: string | undefined
    beforeEach(() => { tenant = undefined })
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])
    const password = 'privacyPassword'

    voteEasyIt('Record the exact meetings and ended participations after switching and leaving', [...tenantAdminKeys], (env) => {
        tenant = 'history' + Date.now()
        createTestTenant(env, tenant, password)
        createMeeting(env.app_url, 'First history meeting').then((first) => {
            createMeeting(env.app_url, 'Second history meeting').then((second) => {
                invitationToken(env.app_url).then((token) => {
                    logout()
                    registerToken(env.app_url, token, password)
                    login(env.app_url, tenant!, token, password)
                    joinMeeting(env.app_url, first)
                    joinMeeting(env.app_url, second)
                    cy.visit(env.app_url + '/participation/?lang=de')
                    cy.contains('tbody tr', 'First history meeting').find('td').last().should('not.be.empty')
                    cy.contains('tbody tr', 'Second history meeting').find('i.fa-handshake').should('exist')
                    cy.visit(env.app_url + '/gatherings/?lang=de')
                    cy.get(`form[action$="/participation/leave/${second}"] button`).click()
                    cy.visit(env.app_url + '/participation/?lang=de')
                    cy.get('tbody tr').should('have.length', 2)
                    for (const title of ['First history meeting', 'Second history meeting']) {
                        cy.contains('tbody tr', title).within(() => {
                            cy.get('td').first().should('not.be.empty')
                            cy.get('td').last().should('not.be.empty')
                            cy.get('i.fa-handshake').should('not.exist')
                        })
                    }
                    logout()
                })
            })
        })
    })

    voteEasyIt('Hide voter identity in anonymous results and retain it in named results', [...tenantAdminKeys], (env) => {
        tenant = 'resultPrivacy' + Date.now()
        const name = tenant
        createTestTenant(env, name, password)
        createMeeting(env.app_url, name).then((meeting) => {
            createProposal(env.app_url, meeting, 'Anonymous', { anonymous: true }).then((anonymous) => {
                createProposal(env.app_url, meeting, 'Named', { anonymous: false }).then((named) => {
                    for (const proposal of [anonymous, named]) cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                    invitationToken(env.app_url).then((token) => {
                        logout()
                        registerToken(env.app_url, token, password)
                        login(env.app_url, name, token, password)
                        cy.visit(env.app_url + '/settings/changeName?lang=de')
                        cy.get('#name').clear().type('Identifiable test voter')
                        cy.get('input[type="submit"]').click()
                        joinMeeting(env.app_url, meeting)
                        for (const proposal of [anonymous, named]) {
                            castVote(env.app_url, proposal, 'Ja')
                            cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                        }
                        // Cast votes exist, but the aggregate overview only shows closed proposals.
                        cy.visit(env.app_url + '/results/' + meeting)
                        cy.get('[data-cy="no-results"]').within(() => {
                            cy.contains('Momentan sind keine Abstimmungsergebnisse zur Anzeige verfügbar.').should('be.visible')
                            cy.contains('Abgegebene Stimmen werden in dieser Übersicht erst angezeigt, wenn die jeweilige Abstimmung beendet wurde.').should('be.visible')
                        })
                        cy.get('tr.table-warning').should('not.exist')
                        // A regular user must not see individual results before closing.
                        cy.request(env.app_url + '/votes/proposal/' + named).then((response) => {
                            expect(response.body.includes('Abgegebene Stimmen für Named'), 'live results hidden').to.eq(false)
                        })
                        logout()
                        login(env.app_url, name, name + '-admin', password)
                        for (const proposal of [anonymous, named]) cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposal)
                        cy.visit(env.app_url + '/results/' + meeting)
                        cy.get('[data-cy="no-results"]').should('not.exist')
                        cy.get('tr.table-warning').should('have.length', 2)
                        cy.visit(env.app_url + '/votes/proposal/' + anonymous)
                        cy.get('tbody i.fa-lock').should('have.length', 1)
                        cy.get('body').should('not.contain.text', 'Identifiable test voter').and('not.contain.text', token)
                        cy.visit(env.app_url + '/votes/proposal/' + named)
                        cy.contains('tbody tr', 'Identifiable test voter').find('li').should('have.text', 'Ja')
                        cy.get('tr.table-secondary td').last().should('have.text', '1')
                        logout()
                    })
                })
            })
        })
    })
})
