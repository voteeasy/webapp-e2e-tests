import { castVote, cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, deleteTenant, invitationToken, joinMeeting, login, loginAsTenantAdmin, logout, registerToken, tenantAdminKeys, toggleTenant, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy organisation lifecycle', () => {
    let tenants: string[] = []
    beforeEach(() => { tenants = [] })
    cleanupTenantsAfterEach(() => tenants)
    const password = 'organisationPassword'

    voteEasyIt('Restore login and unused invitations after reactivation', [...tenantAdminKeys], (env) => {
        const name = 'reactivate' + Date.now()
        tenants.push(name)
        createTestTenant(env, name, password)
        invitationToken(env.app_url).then((token) => {
            logout()
            loginAsTenantAdmin(env)
            const statusIcon = () => cy.get(`tr[data-cy="${name}"] button.btn-outline-secondary i`)
            toggleTenant(env.app_url, name)
            statusIcon().should('have.class', 'fa-toggle-off').and('have.class', 'text-danger')
            logout()
            login(env.app_url, name, name + '-admin', password, 'failure')
            registerToken(env.app_url, token, password, 'failure')
            loginAsTenantAdmin(env)
            toggleTenant(env.app_url, name)
            statusIcon().should('have.class', 'fa-toggle-on').and('have.class', 'text-success')
            logout()
            login(env.app_url, name, name + '-admin', password)
            logout()
            registerToken(env.app_url, token, password)
            login(env.app_url, name, token, password)
            logout()
        })
    })

    voteEasyIt('Revoke an existing regular session when its organisation is deactivated', [...tenantAdminKeys], (env) => {
        const name = 'activeSession' + Date.now()
        tenants.push(name)
        createTestTenant(env, name, password)
        createMeeting(env.app_url, name).then((meeting) => {
            createProposal(env.app_url, meeting, 'Session proposal').then((proposal) => {
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                invitationToken(env.app_url).then((token) => {
                    logout()
                    registerToken(env.app_url, token, password)
                    login(env.app_url, name, token, password)
                    joinMeeting(env.app_url, meeting)
                    cy.getCookies({ log: false }).then((cookies) => {
                        // Preserve the live session while another browser-equivalent session disables the tenant.
                        cy.clearCookies({ log: false })
                        loginAsTenantAdmin(env)
                        toggleTenant(env.app_url, name)
                        logout()
                        cy.clearCookies({ log: false })
                        cookies.forEach((cookie) => cy.setCookie(cookie.name, cookie.value, { log: false }))
                        cy.request({ method: 'POST', url: env.app_url + '/votings/vote/dovote', form: true,
                            failOnStatusCode: false, log: false, body: { voteProposalId: proposal, selectedOptions: 'Ja' },
                        }).then((response) => {
                            expect(response.body.includes('Ihre Stimme wurde erfolgreich abgegeben.'), 'deactivated session cannot vote').to.eq(false)
                        })
                        cy.clearCookies({ log: false })
                        loginAsTenantAdmin(env)
                        toggleTenant(env.app_url, name)
                        logout()
                        login(env.app_url, name, name + '-admin', password)
                        cy.visit(env.app_url + '/votes/proposal/' + proposal)
                        cy.get('tr.table-secondary td').last().should('have.text', '0')
                        logout()
                    })
                })
            })
        })
    })

    voteEasyIt('Remove populated organisation data without affecting another organisation', [...tenantAdminKeys], (env) => {
        const name = 'deletePopulated' + Date.now()
        const survivor = 'survivor' + Date.now()
        tenants.push(name, survivor)
        createTestTenant(env, name, password)
        createMeeting(env.app_url, name).then((meeting) => {
            createProposal(env.app_url, meeting, 'Deleted private proposal').then((proposal) => {
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                joinMeeting(env.app_url, meeting)
                castVote(env.app_url, proposal, 'Ja')
                cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                invitationToken(env.app_url).then((token) => {
                    logout()
                    createTestTenant(env, survivor, password)
                    createMeeting(env.app_url, survivor).then((keptMeeting) => {
                        logout()
                        loginAsTenantAdmin(env)
                        deleteTenant(env.app_url, name)
                        logout()
                        login(env.app_url, name, name + '-admin', password, 'failure')
                        registerToken(env.app_url, token, password, 'failure')
                        login(env.app_url, survivor, survivor + '-admin', password)
                        cy.visit(env.app_url + '/gatherings/?lang=de')
                        cy.contains('tbody tr', survivor).should('exist')
                        for (const url of ['/votings/proposals/' + meeting, '/votes/proposal/' + proposal, '/results/' + meeting]) {
                            // Inspect the server response: empty result pages may not have a chart container.
                            cy.request({ url: env.app_url + url, failOnStatusCode: false }).then((response) => {
                                expect(response.body.includes('Deleted private proposal'), 'deleted data is inaccessible').to.eq(false)
                            })
                        }
                        cy.visit(env.app_url + '/votings/proposals/' + keptMeeting)
                        cy.get('#logout').should('be.visible')
                        logout()
                    })
                })
            })
        })
    })
})
