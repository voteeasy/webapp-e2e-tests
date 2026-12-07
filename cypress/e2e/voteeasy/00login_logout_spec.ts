import { assertAnonymousAccess, assertSessionPersists, login, logout, voteEasyIt } from '../../support/voteeasy'

const regularKeys = ['app_url', 'tenant', 'regular_user', 'regular_pw'] as const
const adminKeys = ['app_url', 'tenant', 'admin_user', 'admin_pw'] as const

function assertExternalLinks(loggedIn: boolean): void {
    cy.get(loggedIn ? 'a.navbar-brand' : 'a').first()
        .should('have.attr', 'href', 'https://voteeasy.aiki-it.de')
    cy.get('a').last().should('have.attr', 'href', 'https://yourvoteeasy.de/impressum-datenschutz/')
        .and('have.attr', 'target', '_blank')
}

describe('VoteEasy login and access control', () => {
    voteEasyIt('Perform login/logout as regular user', [...regularKeys], (env) => {
        login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
        cy.get('#adminmenu').should('not.exist')
        assertSessionPersists(env.app_url)
        logout()
        cy.url().should('include', '/login?success')
        assertAnonymousAccess(env.app_url)
    })

    voteEasyIt('Ensure regular user cannot call superadmin menu items', [...regularKeys], (env) => {
        login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
        cy.request({ url: env.app_url + '/settings/tenant/overdue?lang=de', followRedirect: false, failOnStatusCode: false })
            .then((response) => {
                expect(response.status).to.eq(403)
                expect(response.redirectedToUrl).to.eq(undefined)
            })
        logout()
    })

    voteEasyIt('Show login page with success message after logout', ['app_url'], (env) => {
        cy.visit(env.app_url + '/login?lang=de&success')
        cy.get('.alert').contains('Sie haben sich erfolgreich abgemeldet')
    })

    voteEasyIt('Show login page with credentials error message', ['app_url'], (env) => {
        cy.visit(env.app_url + '/login?lang=de&error')
        cy.get('.alert').contains('Invalide Zugangsdaten')
    })

    voteEasyIt('Perform login/logout as admin user', [...adminKeys], (env) => {
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        cy.get('#footerroles').should('exist')
        cy.get('#adminmenu').should('exist')
        assertSessionPersists(env.app_url)
        logout()
        cy.url().should('include', '/login?success')
        assertAnonymousAccess(env.app_url)
    })

    voteEasyIt('Reject a login without the organisation even with valid user credentials', [...regularKeys], (env) => {
        // Bypass HTML required-field validation to exercise the custom authentication filter.
        cy.request({
            method: 'POST', url: env.app_url + '/login', form: true, log: false,
            body: { username: env.regular_user, password: env.regular_pw },
            followRedirect: false, failOnStatusCode: false,
        }).then((response) => {
            expect(response.status, 'incomplete login is rejected').to.eq(302)
            const target = new URL(String(response.headers.location), env.app_url)
            expect(target.pathname).to.eq(new URL(env.app_url.replace(/\/$/, '') + '/login').pathname)
            expect(target.searchParams.has('error')).to.eq(true)
        })
        assertAnonymousAccess(env.app_url)
    })

    voteEasyIt('Reject an incorrect password without establishing a session', [...regularKeys], (env) => {
        login(env.app_url, env.tenant, env.regular_user, env.regular_pw + '-invalid', 'failure')
        assertAnonymousAccess(env.app_url)
    })

    voteEasyIt('Verify formal links on login page', ['app_url'], (env) => {
        cy.visit(env.app_url + '?lang=de')
        cy.url().should('include', '/login')
        cy.contains('Zurück zur Webseite')
        cy.contains('Impressum/ Datenschutz')
        assertExternalLinks(false)
    })

    voteEasyIt('Verify formal links as admin user', [...adminKeys], (env) => {
        login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
        assertExternalLinks(true)
        cy.get('a.navbar-brand').should('have.attr', 'target', '_blank')
        cy.contains('© 2020')
        logout()
    })
})
