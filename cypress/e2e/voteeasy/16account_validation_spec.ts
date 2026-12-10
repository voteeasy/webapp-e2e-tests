import { cleanupTenantsAfterEach, createTestTenant, invitationToken, login, logout, registerToken, tenantAdminKeys, typePassword, voteEasyIt } from '../../support/voteeasy'

const invalidPasswords = [
    { label: 'mismatched', password: 'validPassword', passwordAgain: 'differentPassword' },
    { label: 'empty', password: '', passwordAgain: '' },
    { label: 'too short', password: 'four', passwordAgain: 'four' },
    { label: 'too long', password: 'x'.repeat(21), passwordAgain: 'x'.repeat(21) },
    { label: 'containing whitespace', password: 'not allowed', passwordAgain: 'not allowed' },
]

describe('VoteEasy account validation and regular user settings', () => {
    let tenant: string | undefined
    beforeEach(() => { tenant = undefined })
    cleanupTenantsAfterEach(() => tenant ? [tenant] : [])

    for (const invalid of invalidPasswords) {
        voteEasyIt(`Reject ${invalid.label} registration passwords without redeeming the token`, [...tenantAdminKeys], (env) => {
            tenant = 'registration' + Date.now()
            createTestTenant(env, tenant, 'accountPassword')
            invitationToken(env.app_url).then((token) => {
                logout()
                // Bypass browser validation to exercise server-side validation as well.
                cy.request({ method: 'POST', url: env.app_url + '/register', form: true, log: false,
                    body: { token, password: invalid.password, passwordAgain: invalid.passwordAgain },
                }).then((response) => {
                    expect(response.body.includes('Dein Benutzerzugang wurde erfolgreich angelegt.'), 'invalid registration rejected').to.eq(false)
                    expect(response.body.includes('text-danger'), 'validation error displayed').to.eq(true)
                })
                registerToken(env.app_url, token, 'accountPassword')
                login(env.app_url, tenant!, token, 'accountPassword')
                logout()
            })
        })
    }

    voteEasyIt('Keep the old password after invalid changes and persist valid regular-user settings', [...tenantAdminKeys], (env) => {
        tenant = 'regularSettings' + Date.now()
        const name = tenant
        createTestTenant(env, name, 'accountPassword')
        invitationToken(env.app_url).then((token) => {
            logout()
            registerToken(env.app_url, token, 'accountPassword')
            login(env.app_url, name, token, 'accountPassword')
            for (const invalid of invalidPasswords) {
                cy.request({ method: 'POST', url: env.app_url + '/settings/changePassword', form: true, log: false,
                    body: { password: invalid.password, passwordAgain: invalid.passwordAgain },
                }).then((response) => {
                    expect(response.body.includes('text-danger'), `${invalid.label} password rejected`).to.eq(true)
                    expect(response.body.includes('Sie haben Ihr Passwort erfolgreich verändert'), 'no password change').to.eq(false)
                })
                logout()
                login(env.app_url, name, token, 'accountPassword')
            }
            const displayName = `Jörg, Müller / Team \\ & <Planung> "A" 'B'`
            cy.visit(env.app_url + '/settings/changeName?lang=de')
            cy.get('#name').clear().type(displayName, { parseSpecialCharSequences: false })
            cy.get('input[type="submit"]').click()
            cy.contains('Ihr Benutzername wurde angepasst.')
            cy.visit(env.app_url + '/settings/changePassword?lang=de')
            typePassword('#password', 'changedPassword')
            typePassword('#passwordAgain', 'changedPassword')
            cy.get('#passwordAgain').blur()
            cy.get('input[type="submit"]').click()
            cy.contains('Sie haben Ihr Passwort erfolgreich verändert')
            logout()
            login(env.app_url, name, token, 'accountPassword', 'failure')
            login(env.app_url, name, token, 'changedPassword')
            cy.contains('Eingeloggt als: ' + token + ' / ' + displayName).should('be.visible')
            cy.visit(env.app_url + '/settings/changeName?lang=de')
            cy.get('#name').should('have.value', displayName)
            logout()
        })
    })
})
