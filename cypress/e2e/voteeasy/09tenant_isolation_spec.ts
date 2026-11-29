import { cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, login, logout, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy tenant isolation', () => {
    let tenants: string[] = []
    cleanupTenantsAfterEach(() => tenants)

    voteEasyIt('Keep foreign meetings and proposals inaccessible to an organisation admin', [...tenantAdminKeys], (env) => {
        const stamp = Date.now()
        // Include 13 deliberately to guard against the former login separator collision.
        const owner = 'isolation13B' + stamp
        const visitor = 'isolation13A' + stamp
        const password = 'isolationPassword'
        const title = 'Private meeting ' + stamp
        const proposal = 'Private proposal ' + stamp
        tenants = [owner, visitor]

        // 1. Create the owner organisation and its private meeting and proposal.
        createTestTenant(env, owner, password)
        createMeeting(env.app_url, title).then((meetingId) => {
            createProposal(env.app_url, meetingId, proposal).then((proposalId) => {
                logout()

                // 2. Sign in as an admin of a different organisation.
                createTestTenant(env, visitor, password)
                cy.visit(env.app_url + '/gatherings/?lang=de')
                cy.contains('tbody tr', title).should('not.exist')

                // 3. Direct URLs must not disclose foreign proposal or voting data.
                for (const path of ['/votings/proposals/' + meetingId, '/votings/vote/' + proposalId]) {
                    cy.visit(env.app_url + path, { failOnStatusCode: false })
                    cy.get('body').should('not.contain.text', proposal)
                }
                // 4. A direct deletion attempt must not remove the foreign meeting.
                cy.request({ method: 'POST', url: env.app_url + '/gatherings/delete/' + meetingId, failOnStatusCode: false })
                logout()
                login(env.app_url, owner, owner + '-admin', password)
                cy.visit(env.app_url + '/gatherings/?lang=de')
                cy.contains('tbody tr', title).should('exist')
                cy.visit(env.app_url + '/votings/proposals/' + meetingId)
                cy.get(`tr[data-cy="${proposal}"]`).should('exist')
                logout()
            })
        })
        // 5. The shared afterEach cleanup removes only these two organisations.
    })
})
