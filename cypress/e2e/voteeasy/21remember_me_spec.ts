import { assertAnonymousAccess, login, logout, voteEasyIt } from '../../support/voteeasy'

const rememberCookie = 'remember-me'

// Simulate loss of browser-session cookies without logging out: logout also deletes Remember-me.
function discardSessionCookies(): void {
    cy.getCookies({ log: false }).then((cookies) => {
        cookies.filter((cookie) => cookie.name !== rememberCookie).forEach((cookie) => {
            cy.clearCookie(cookie.name, { domain: cookie.domain, log: false })
        })
    })
    cy.getCookie('JSESSIONID', { log: false }).should((cookie) => {
        expect(cookie === null, 'HTTP session cookie has been removed').to.eq(true)
    })
}

function assertNoRememberCookie(): void {
    cy.getCookie(rememberCookie, { log: false }).should((cookie) => {
        expect(cookie === null, 'no Remember-me cookie remains').to.eq(true)
    })
}

describe('VoteEasy Remember-me login', () => {
    // These tests create no application records. Remove browser credentials even after a failed assertion.
    afterEach(() => cy.clearAllCookies({ log: false }))

    for (const admin of [false, true]) {
        const keys = admin
            ? ['app_url', 'tenant', 'admin_user', 'admin_pw'] as const
            : ['app_url', 'tenant', 'regular_user', 'regular_pw'] as const
        voteEasyIt(`Restore the ${admin ? 'administrator' : 'regular user'} login from Remember-me without a session cookie`,
            [...keys], (env) => {
                const username = admin ? env.admin_user : env.regular_user
                const password = admin ? env.admin_pw : env.regular_pw
                login(env.app_url, env.tenant, username, password, 'success', true)
                cy.getCookie(rememberCookie, { log: false }).should((cookie) => {
                    expect(cookie !== null, 'Remember-me cookie was issued').to.eq(true)
                    expect(cookie?.httpOnly === true, 'Remember-me cookie is HTTP-only').to.eq(true)
                    expect(typeof cookie?.expiry === 'number' && cookie.expiry > Date.now() / 1000,
                        'Remember-me cookie persists beyond the browser session').to.eq(true)
                })
                discardSessionCookies()
                cy.visit(env.app_url + '/gatherings/?lang=de')
                cy.location('pathname').should('eq', new URL(env.app_url.replace(/\/$/, '') + '/gatherings/').pathname)
                cy.get('#logout').should('be.visible')
                cy.get('#adminmenu').should(admin ? 'exist' : 'not.exist')
                cy.reload()
                cy.get('#logout').should('be.visible')
                logout()
                assertNoRememberCookie()
                discardSessionCookies()
                assertAnonymousAccess(env.app_url)
            })
    }

    voteEasyIt('Do not restore a login when Remember-me was not selected',
        ['app_url', 'tenant', 'regular_user', 'regular_pw'], (env) => {
            login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
            assertNoRememberCookie()
            discardSessionCookies()
            assertAnonymousAccess(env.app_url)
            cy.visit(env.app_url + '/gatherings/?lang=de')
            cy.get('#login').should('be.visible')
            cy.get('#logout').should('not.exist')
        })
})
