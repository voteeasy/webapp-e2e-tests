import { castVote, cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, invitationToken, joinMeeting, login, logout, registerToken, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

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

                    // 4. Repeated submission must keep the original vote, not add another.
                    castVote(env.app_url, proposalId, 'Nein')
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

                    // 6. Closed proposals reject even a direct vote form submission.
                    login(env.app_url, name, token, password)
                    joinMeeting(env.app_url, meetingId)
                    castVote(env.app_url, proposalId, 'Nein')
                    cy.contains('Die Stimmabgabe wurde bereits geschlossen, daher ist keine Wahl mehr erlaubt.')
                    logout()
                })
            })
        })
        // 7. The shared cleanup removes the complete test organisation.
    })
})
