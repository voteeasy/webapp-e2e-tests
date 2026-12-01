import { castVote, createMeeting, createProposal, joinMeeting, login, logout, VoteEasyEnv, voteEasyIt } from '../../support/voteeasy'

const keys = ['app_url', 'tenant', 'admin_user', 'admin_pw', 'regular_user', 'regular_pw',
    'another_regular_user', 'another_regular_pw'] as const

describe('VoteEasy multi-user voting and meeting boundaries', () => {
    let meetings: string[] = []
    beforeEach(() => { meetings = [] })
    afterEach(() => {
        cy.env<Pick<VoteEasyEnv, 'app_url' | 'tenant' | 'admin_user' | 'admin_pw'>>(
            ['app_url', 'tenant', 'admin_user', 'admin_pw'], { log: false },
        ).then((env) => {
            cy.clearCookies()
            login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
            meetings.forEach((title) => {
                cy.visit(env.app_url + '/gatherings/?lang=de')
                cy.get('body').then(($body) => {
                    if ($body.find('tbody tr').toArray().some((row) => row.textContent?.includes(title))) {
                        cy.contains('tbody tr', title).find('form[action*="/gatherings/delete/"] button').click()
                        cy.contains('tbody tr', title).should('not.exist')
                    }
                })
            })
            logout()
        })
    })

    const newMeeting = (appUrl: string, label: string) => {
        const title = `E2E multiuser ${label} ${Date.now()}`
        // Record before submission so cleanup also covers a partially completed creation.
        meetings.push(title)
        return createMeeting(appUrl, title)
    }
    const assertResults = (appUrl: string, proposalId: string, choices: string[]) => {
        cy.visit(appUrl + '/votes/proposal/' + proposalId)
        cy.get('tbody tr.table-secondary td').last().should('have.text', String(choices.length))
        cy.get('tbody tr:not(.table-secondary) li').then(($options) => {
            expect($options.toArray().map((option) => option.textContent).sort()).to.deep.equal([...choices].sort())
        })
    }
    // Submit independently of the visible form, as a stale browser tab could do.
    const submitVote = (appUrl: string, proposalId: string, selectedOptions = 'Ja') => cy.request({
        method: 'POST', url: appUrl + '/votings/vote/dovote', form: true,
        body: { voteProposalId: proposalId, selectedOptions },
    })

    voteEasyIt('Count both regular users independently and preserve votes across login and proposals', [...keys], (env) => {
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        newMeeting(env.app_url, 'results').then((meetingId) => {
            createProposal(env.app_url, meetingId, 'First ' + meetingId).then((first) => {
                createProposal(env.app_url, meetingId, 'Second ' + meetingId).then((second) => {
                    for (const id of [first, second]) cy.visit(env.app_url + '/votings/proposals/startVoting/' + id)
                    logout()
                    login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
                    joinMeeting(env.app_url, meetingId)
                    castVote(env.app_url, first, 'Ja')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                    castVote(env.app_url, second, 'Enthaltung')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                    logout()
                    login(env.app_url, env.tenant, env.another_regular_user, env.another_regular_pw)
                    joinMeeting(env.app_url, meetingId)
                    castVote(env.app_url, first, 'Nein')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                    castVote(env.app_url, second, 'Enthaltung')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                    logout()
                    login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
                    joinMeeting(env.app_url, meetingId)
                    castVote(env.app_url, first, 'Nein')
                    cy.contains('tbody tr', 'First ' + meetingId).find('li').should('have.text', 'Ja')
                    logout()
                    login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
                    for (const id of [first, second]) cy.visit(env.app_url + '/votings/proposals/endVoting/' + id)
                    assertResults(env.app_url, first, ['Ja', 'Nein'])
                    assertResults(env.app_url, second, ['Enthaltung', 'Enthaltung'])
                    cy.visit(env.app_url + '/results/' + meetingId)
                    for (const [title, expected] of [
                        ['First ' + meetingId, { Ja: 1, Nein: 1, Enthaltung: 0 }],
                        ['Second ' + meetingId, { Ja: 0, Nein: 0, Enthaltung: 2 }],
                    ] as const) {
                        cy.contains('tr.table-warning', title).find('td').eq(1).should('have.text', '2')
                        cy.contains('tr.table-warning', title).then(($row) => {
                            const counts = Object.fromEntries($row.nextUntil('.table-warning').toArray()
                                .filter((row) => row.querySelectorAll('td').length === 2)
                                .map((row) => [row.children[0].textContent, Number(row.children[1].textContent)]))
                            expect(counts, 'aggregated option counts').to.deep.equal(expected)
                        })
                    }
                    logout()
                    // Results are also available to regular users after closing.
                    login(env.app_url, env.tenant, env.another_regular_user, env.another_regular_pw)
                    assertResults(env.app_url, first, ['Ja', 'Nein'])
                    logout()
                })
            })
        })
    })

    voteEasyIt('Reject votes from another meeting, stale forms after leaving and invented options', [...keys], (env) => {
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        newMeeting(env.app_url, 'target').then((target) => {
            createProposal(env.app_url, target, 'Boundary ' + target).then((proposal) => {
                cy.visit(env.app_url + '/votings/proposals/startVoting/' + proposal)
                newMeeting(env.app_url, 'other').then((other) => {
                    logout()
                    login(env.app_url, env.tenant, env.another_regular_user, env.another_regular_pw)
                    joinMeeting(env.app_url, other)
                    cy.visit(env.app_url + '/votings/vote/' + proposal)
                    cy.contains('Bevor abgestimmt werden kann, muss einem Meeting beigetreten werden.')
                    submitVote(env.app_url, proposal).its('body').should('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                    joinMeeting(env.app_url, target)
                    submitVote(env.app_url, proposal, 'invented-option').its('body').should('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                    cy.visit(env.app_url + '/gatherings/?lang=de')
                    cy.get(`form[action$="/participation/leave/${target}"] button`).click()
                    submitVote(env.app_url, proposal).its('body').should('not.contain', 'Ihre Stimme wurde erfolgreich abgegeben.')
                    logout()
                    login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
                    cy.visit(env.app_url + '/votes/proposal/' + proposal)
                    cy.get('tbody tr.table-secondary td').last().should('have.text', '0')
                    // Failed attempts must not consume this user's right to cast a valid vote.
                    logout()
                    login(env.app_url, env.tenant, env.another_regular_user, env.another_regular_pw)
                    joinMeeting(env.app_url, target)
                    castVote(env.app_url, proposal, 'Ja')
                    cy.contains('Ihre Stimme wurde erfolgreich abgegeben.')
                    logout()
                    login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
                    cy.visit(env.app_url + '/votings/proposals/endVoting/' + proposal)
                    assertResults(env.app_url, proposal, ['Ja'])
                    logout()
                })
            })
        })
    })

    voteEasyIt('Prevent regular users from starting, closing or deleting a proposal', [...keys], (env) => {
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        newMeeting(env.app_url, 'permissions').then((meeting) => {
            createProposal(env.app_url, meeting, 'Protected ' + meeting).then((proposal) => {
                logout()
                login(env.app_url, env.tenant, env.another_regular_user, env.another_regular_pw)
                for (const action of ['startVoting', 'endVoting', 'delete']) {
                    cy.request({ method: action === 'delete' ? 'POST' : 'GET',
                        url: `${env.app_url}/votings/proposals/${action}/${proposal}`,
                        followRedirect: false, failOnStatusCode: false })
                        .its('status').should('eq', 403)
                }
                logout()
                login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
                cy.visit(env.app_url + '/votings/proposals/' + meeting)
                cy.get(`tr[data-cy="Protected ${meeting}"]`).within(() => {
                    cy.get('a[href*="/startVoting/"]').should('exist')
                    cy.get('a[href*="/endVoting/"]').should('not.exist')
                })
                logout()
            })
        })
    })
})
