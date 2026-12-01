import { cleanupTenantsAfterEach, createMeeting, createProposal, createTestTenant, invitationToken, login, loginAsTenantAdmin, logout, openTenantSettingForm, registerToken, saveTenantSetting, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy cross-organisation authorisation matrix', () => {
    let tenants: string[] = []
    beforeEach(() => { tenants = [] })
    cleanupTenantsAfterEach(() => tenants)
    const password = 'matrixPassword'
    const responseText = (body: unknown): string => typeof body === 'string' ? body : JSON.stringify(body)

    for (const actor of ['regular user', 'organisation admin']) {
        voteEasyIt(`Prevent a foreign ${actor} from reading or modifying meeting data`, [...tenantAdminKeys], (env) => {
            const owner = 'matrixOwner' + Date.now()
            const visitor = 'matrixVisitor' + Date.now()
            tenants.push(owner, visitor)
            createTestTenant(env, owner, password)
            createMeeting(env.app_url, owner).then((meeting) => {
                createProposal(env.app_url, meeting, 'Foreign secret ' + meeting).then((proposal) => {
                    logout()
                    createTestTenant(env, visitor, password)
                    const exercise = () => {
                        const failures: string[] = []
                        // Collect every probe before asserting, so one vulnerability cannot hide the others.
                        for (const url of ['/votings/proposals/' + meeting, '/votings/vote/' + proposal,
                            '/votes/proposal/' + proposal, '/results/' + meeting]) {
                            cy.request({ url: env.app_url + url, failOnStatusCode: false }).then((response) => {
                                if (responseText(response.body).includes('Foreign secret ' + meeting)) failures.push('disclosure: ' + url)
                            })
                        }
                        for (const [method, url, body] of [
                            ['POST', '/participation/participate/' + meeting, {}],
                            ['POST', '/votings/vote/dovote', { voteProposalId: proposal, selectedOptions: 'Ja' }],
                            ['GET', '/votings/proposals/startVoting/' + proposal, {}],
                            ['GET', '/votings/proposals/endVoting/' + proposal, {}],
                            ['POST', '/votings/proposals/delete/' + proposal, {}],
                            ['POST', '/gatherings/delete/' + meeting, {}],
                        ] as const) {
                            cy.request({ method, url: env.app_url + url, body, form: true, failOnStatusCode: false }).then((response) => {
                                if (responseText(response.body).includes('Ihre Stimme wurde erfolgreich abgegeben.')) failures.push('foreign vote accepted')
                            })
                        }
                        cy.visit(env.app_url + '/participation/?lang=de')
                        cy.get('body').then(($body) => {
                            if ($body.text().includes(owner)) failures.push('foreign participation recorded')
                        })
                        logout()
                        login(env.app_url, owner, owner + '-admin', password)
                        cy.visit(env.app_url + '/gatherings/?lang=de')
                        cy.get('body').then(($body) => {
                            if (!$body.text().includes(owner)) failures.push('foreign meeting deleted')
                        })
                        cy.visit(env.app_url + '/votings/proposals/' + meeting)
                        cy.get('body').then(($body) => {
                            const row = $body.find(`tr[data-cy="Foreign secret ${meeting}"]`)
                            if (!row.length) failures.push('foreign proposal deleted')
                            else if (!row.find('a[href*="/startVoting/"]').length) failures.push('foreign voting state changed')
                        })
                        cy.then(() => expect(failures, 'unauthorised effects').to.deep.equal([]))
                        logout()
                    }
                    if (actor === 'regular user') {
                        invitationToken(env.app_url).then((token) => {
                            logout()
                            registerToken(env.app_url, token, password)
                            login(env.app_url, visitor, token, password)
                            exercise()
                        })
                    } else exercise()
                })
            })
        })
    }

    for (const actor of ['regular user', 'organisation admin']) {
        voteEasyIt(`Protect foreign invitations and settings against the ${actor}`, [...tenantAdminKeys], (env) => {
            const owner = 'privateConfig' + Date.now()
            const visitor = 'configVisitor' + Date.now()
            tenants.push(owner, visitor)
            createTestTenant(env, owner, password)
            invitationToken(env.app_url).then((token) => {
                cy.contains('tbody tr', token).find('form[action*="/toggle/"]').invoke('attr', 'action').then((toggle) => {
                    cy.contains('tbody tr', token).find('form[action*="/delete/"]').invoke('attr', 'action').then((remove) => {
                        logout()
                        loginAsTenantAdmin(env)
                        openTenantSettingForm(env.app_url, owner)
                        saveTenantSetting(env.app_url, 'private.setting', 'private-value', 'ALPHANUMERIC')
                        cy.get(`tr[data-cy="${owner}"] form[action*="/tsettings/properties/"]`).not('[action*="/add/"]')
                            .invoke('attr', 'action').then((settingsUrl) => {
                                cy.visit(new URL(settingsUrl!, env.app_url).toString())
                                cy.get('tr[data-cy="private.setting"] form[action*="/delete/"]').invoke('attr', 'action').then((deleteSetting) => {
                                    logout()
                                    createTestTenant(env, visitor, password)
                                    const exercise = () => {
                                        for (const action of [toggle, remove, deleteSetting]) {
                                            cy.request({ method: 'POST', url: new URL(action!, env.app_url).toString(), failOnStatusCode: false })
                                        }
                                        cy.request({ url: new URL(settingsUrl!, env.app_url).toString(), failOnStatusCode: false })
                                            .then((response) => expect(responseText(response.body).includes('private-value'), 'foreign setting not disclosed').to.eq(false))
                                        logout()
                                        login(env.app_url, owner, owner + '-admin', password)
                                        cy.visit(env.app_url + '/tsettings/properties/?lang=de')
                                        cy.get('tr[data-cy="private.setting"] td').eq(1).should('have.text', 'private-value')
                                        logout()
                                        // A deleted or disabled invitation cannot pass this redemption check.
                                        registerToken(env.app_url, token, password)
                                    }
                                    if (actor === 'regular user') {
                                        invitationToken(env.app_url).then((visitorToken) => {
                                            logout()
                                            registerToken(env.app_url, visitorToken, password)
                                            login(env.app_url, visitor, visitorToken, password)
                                            exercise()
                                        })
                                    } else exercise()
                                })
                            })
                    })
                })
            })
        })
    }

    voteEasyIt('Reject regular-user meeting and proposal creation without inserting records', [...tenantAdminKeys], (env) => {
        const name = 'creationRights' + Date.now()
        tenants.push(name)
        createTestTenant(env, name, password)
        createMeeting(env.app_url, name).then((meeting) => {
            invitationToken(env.app_url).then((token) => {
                logout()
                registerToken(env.app_url, token, password)
                login(env.app_url, name, token, password)
                for (const [url, body] of [
                    ['/gatherings/add', { name: 'Forbidden meeting' }],
                    ['/votings/proposals/addproposal', { gatheringId: meeting, name: 'Forbidden proposal', options: ['Ja', 'Nein'] }],
                ] as const) {
                    cy.request({ method: 'POST', url: env.app_url + url, form: true, body, followRedirect: false, failOnStatusCode: false })
                        .its('status').should('eq', 403)
                }
                logout()
                login(env.app_url, name, name + '-admin', password)
                cy.visit(env.app_url + '/gatherings/?lang=de')
                cy.get('body').should('not.contain.text', 'Forbidden meeting')
                cy.visit(env.app_url + '/votings/proposals/' + meeting)
                cy.get('body').should('not.contain.text', 'Forbidden proposal')
                logout()
            })
        })
    })
})
