import { castVote, cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, invitationToken, joinMeeting, login, logout, registerToken, submitVoteDirectly, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy voting rules', () => {
    let tenant: string | undefined
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])

    voteEasyIt('Enforce admin exclusion, one vote, closed voting and anonymous results', [...tenantAdminKeys], (env) => {
        tenant = 'votingRules' + Date.now()
        const name = tenant
        const password = 'votingPassword'
        const title = 'Rules proposal ' + Date.now()

        // 1. Create an anonymous proposal that excludes administrators.
        createTestTenant(env, name, password)
        createMeeting(env.app_url, title).then((meetingId) => {
            createProposal(env.app_url, meetingId, title, { anonymous: true, adminVoting: false }).then((proposalId) => {
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposalId)
                joinMeeting(env.app_url, meetingId)

                // 2. Direct form submission must not bypass admin exclusion.
                castVote(env.app_url, proposalId, 'Ja')
                cy.contains('Admin-Nutzer dürfen bei diesem Beschlussvorschlag nicht mit abstimmen.')

                // 3. Register a regular user and cast one valid vote.
                invitationToken(env.app_url).then((token) => {
                    logout()
                    registerToken(env.app_url, token, password)
                    login(env.app_url, name, token, password)
                    joinMeeting(env.app_url, meetingId)
                    castVote(env.app_url, proposalId, 'Ja')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')

                    // 4. Identical POST replays and a changed choice must all preserve the single original vote.
                    const duplicateMessage = 'Sie dürfen maximal einmal Ihre Stimme abgeben, was Sie bereits getan haben. Eine doppelte Stimmabgabe ist nicht möglich.'
                    for (let replay = 0; replay < 2; replay++) {
                        submitVoteDirectly(env.app_url, proposalId, 'Ja').its('body').should('contain', duplicateMessage)
                            .and('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                    }
                    castVote(env.app_url, proposalId, 'Nein')
                    cy.contains(duplicateMessage).should('be.visible')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.').should('not.exist')
                    logout()
                    login(env.app_url, name, name + '-admin', password)
                    cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposalId)

                    // 5. Anonymous results contain one vote and do not reveal the user.
                    cy.visit(env.app_url + '/votes/proposal/' + proposalId)
                    cy.get('tbody tr').not('.table-secondary').should('have.length', 1)
                    cy.get('tbody tr').not('.table-secondary').contains('Ja')
                    cy.get('tbody tr').not('.table-secondary').should('not.contain.text', token)
                    cy.get('tbody tr.table-secondary td').last().should('have.text', '1')
                    logout()

                    // 6. Closed proposals have no voting link and no accessible vote form.
                    const closedMessage = 'Die Stimmabgabe wurde bereits geschlossen, daher ist keine Wahl mehr erlaubt.'
                    login(env.app_url, name, token, password)
                    joinMeeting(env.app_url, meetingId)
                    cy.visit(env.app_url + '/votings/proposals/' + meetingId)
                    cy.get(`tr[data-cy="${title}"] a[href*="/votings/vote/"]`).should('not.exist')
                    cy.visit(env.app_url + '/votings/vote/' + proposalId)
                    cy.location('pathname').should('include', '/gatherings/')
                    cy.contains(closedMessage).should('be.visible')
                    cy.get('input[type="radio"]').should('not.exist')

                    // 7. A stale POST is also rejected, without adding or changing the original vote.
                    submitVoteDirectly(env.app_url, proposalId, 'Nein').its('body').should('contain', closedMessage)
                        .and('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                    cy.visit(env.app_url + '/votes/proposal/' + proposalId)
                    cy.get('tbody tr.table-secondary td').last().should('have.text', '1')
                    cy.get('tbody li').should('have.length', 1).and('have.text', 'Ja')
                    logout()
                })
            })
        })
        // 8. The shared cleanup removes the complete test organisation.
    })
})
