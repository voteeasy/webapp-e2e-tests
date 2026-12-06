import { voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy Register by token form', () => {
    voteEasyIt('can be controlled and prefilled by URL parameter', ['app_url'], (env) => {
        // Only the token is prefilled by the app; passwords must be entered twice.
        // No invitation token is redeemed by this form-only test.
        const params = new URLSearchParams({ lang: 'de', uu: 'mytesttoken' })
        cy.visit(env.app_url + '/register?' + params)
        cy.get('#token').should('have.value', 'mytesttoken')
        cy.get('#password').should('have.value', '')
        cy.get('#passwordAgain').should('have.value', '')
    })
})
