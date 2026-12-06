import { castVote, cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, joinMeeting, logout, submitVoteDirectly, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy voting lifecycle', () => {
    let tenant: string | undefined
    beforeEach(() => { tenant = undefined })
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])

    voteEasyIt('Reject a direct vote before starting without consuming the voting right', [...tenantAdminKeys], (env) => {
        tenant = 'beforeStart' + Date.now()
        createTestTenant(env, tenant, 'lifecyclePassword')
        createMeeting(env.app_url, tenant).then((meeting) => {
            createProposal(env.app_url, meeting, 'Not started').then((proposal) => {
                const notStartedMessage = 'Die Abstimmung wurde noch nicht gestartet oder bereits beendet.'
                joinMeeting(env.app_url, meeting)
                cy.visit(env.app_url + '/votings/proposals/' + meeting)
                cy.get('tr[data-cy="Not started"]').within(() => {
                    cy.contains(notStartedMessage).should('be.visible')
                    cy.get('a[href*="/votings/vote/"]').should('not.exist')
                })
                cy.visit(env.app_url + '/votings/vote/' + proposal)
                cy.location('pathname').should('include', '/gatherings/')
                cy.contains(notStartedMessage).should('be.visible')
                cy.get('input[type="radio"]').should('not.exist')
                submitVoteDirectly(env.app_url, proposal, 'Ja').its('body').should('contain', notStartedMessage)
                    .and('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                cy.visit(env.app_url + '/votes/proposal/' + proposal)
                cy.get('tr.table-secondary td').last().should('have.text', '0')
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                cy.get('tr[data-cy="Not started"] a[href*="/votings/vote/"]').should('be.visible')
                castVote(env.app_url, proposal, 'Nein')
                cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                cy.visit(env.app_url + '/votes/proposal/' + proposal)
                cy.get('tr.table-secondary td').last().should('have.text', '1')
                cy.get('tbody li').should('have.text', 'Nein')
                logout()
            })
        })
    })

    voteEasyIt('Keep start and end transitions idempotent and never reopen a closed vote', [...tenantAdminKeys], (env) => {
        tenant = 'transitions' + Date.now()
        createTestTenant(env, tenant, 'lifecyclePassword')
        createMeeting(env.app_url, tenant).then((meeting) => {
            createProposal(env.app_url, meeting, 'Transitions').then((proposal) => {
                const row = () => cy.get('tr[data-cy="Transitions"]')
                cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposal)
                row().find('a[href*="/startVoting/"]').should('exist')
                row().contains('Die Abstimmung wurde noch nicht gestartet oder bereits beendet.').should('be.visible')
                row().find('a[href*="/votings/vote/"]').should('not.exist')
                for (let attempt = 0; attempt < 2; attempt++) {
                    cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                    row().find('a[href*="/endVoting/"]').should('exist')
                }
                joinMeeting(env.app_url, meeting)
                castVote(env.app_url, proposal, 'Ja')
                cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                const closedMessage = 'Die Stimmabgabe wurde bereits geschlossen, daher ist keine Wahl mehr erlaubt.'
                for (let attempt = 0; attempt < 2; attempt++) cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposal)
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                // Repeated start must not reopen a closed vote or expose a voting link.
                row().find('a[href*="/votings/vote/"]').should('not.exist')
                row().find('a[href*="/startVoting/"]').should('not.exist')
                row().contains('Die Stimmabgabe wurde erfolgreich beendet/abgeschlossen.').should('be.visible')
                cy.visit(env.app_url + '/votings/vote/' + proposal)
                cy.location('pathname').should('include', '/gatherings/')
                cy.contains(closedMessage).should('be.visible')
                cy.get('input[type="radio"]').should('not.exist')
                submitVoteDirectly(env.app_url, proposal, 'Nein').its('body').should('contain', closedMessage)
                    .and('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                cy.visit(env.app_url + '/votes/proposal/' + proposal)
                cy.get('tr.table-secondary td').last().should('have.text', '1')
                cy.get('tbody li').should('have.text', 'Ja')
                logout()
            })
        })
    })

    voteEasyIt('Display a closed proposal with no votes as zero in both result views', [...tenantAdminKeys], (env) => {
        tenant = 'emptyResult' + Date.now()
        createTestTenant(env, tenant, 'lifecyclePassword')
        createMeeting(env.app_url, tenant).then((meeting) => {
            createProposal(env.app_url, meeting, 'Empty result').then((proposal) => {
                cy.visit(env.app_url + '/results/' + meeting)
                cy.get('[data-cy="no-results"]').should('contain.text', 'Momentan sind keine Abstimmungsergebnisse zur Anzeige verfügbar.')
                    .and('contain.text', 'Abgegebene Stimmen werden in dieser Übersicht erst angezeigt, wenn die jeweilige Abstimmung beendet wurde.')
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposal)
                cy.visit(env.app_url + '/votes/proposal/' + proposal)
                cy.get('tr.table-secondary td').last().should('have.text', '0')
                cy.get('tbody li').should('not.exist')
                cy.visit(env.app_url + '/results/' + meeting)
                cy.contains('tr.table-warning', 'Empty result').find('td').eq(1).should('have.text', '0')
                cy.get('[data-cy="no-results"]').should('not.exist')
                cy.get('tbody tr').not('.table-warning').find('td[colspan="3"]').each(($cell) => {
                    expect($cell.text()).to.eq('0')
                })
                logout()
            })
        })
    })
})
