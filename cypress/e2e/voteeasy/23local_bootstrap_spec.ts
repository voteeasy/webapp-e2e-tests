import { loginAsTenantAdmin, logout, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy local Bootstrap 5 UI', () => {
    voteEasyIt('Use local assets for dropdowns, responsive navigation, modals and charts', [...tenantAdminKeys], (env) => {
        const origin = new URL(env.app_url).origin
        const externalRequests: string[] = []
        cy.intercept('https://**', (request) => {
            if (new URL(request.url).origin !== origin) {
                externalRequests.push(new URL(request.url).hostname)
                request.destroy()
            } else request.continue()
        })
        loginAsTenantAdmin(env)
        cy.window().should((window) => {
            const ui = window as unknown as {
                jQuery: { fn: { jquery: string } }
                bootstrap: { Modal: { VERSION: string } }
            }
            expect(ui.jQuery.fn.jquery).to.eq('3.7.1')
            expect(ui.bootstrap.Modal.VERSION).to.eq('5.3.9')
        })
        cy.viewport(375, 812)
        cy.get('.navbar-toggler').should('be.visible').click()
        cy.get('#navbarCollapse').should('be.visible').and('have.class', 'show')
        cy.get('#navbarDropdownAdmin').click().should('have.attr', 'aria-expanded', 'true')
        cy.get('#navbarDropdownAdmin').click()
        cy.get('.navbar-toggler').click()
        cy.get('#navbarCollapse').should('not.be.visible')
        cy.viewport(1280, 900)
        cy.visit(env.app_url + '/settings/tenant/?lang=de')
        // Opening and cancelling the dialog must not delete any baseline organisation.
        cy.get('button[data-bs-toggle="modal"]').first().click()
        cy.get('.modal.show').should('be.visible').find('.modal-dialog').should('have.css', 'transform', 'none')
        cy.get('.modal.show').find('button[data-bs-dismiss="modal"]').first().click()
        cy.get('.modal.show').should('not.exist')
        cy.visit(env.app_url + '/admin/cardinality?lang=de')
        cy.get('#cardinality-chart').should('be.visible')
        cy.window().should((window) => {
            const chart = (window as unknown as { Chart: { getChart: (id: string) => { data: { datasets: { data: number[] }[] } } } }).Chart.getChart('cardinality-chart')
            expect(chart.data.datasets[0].data.length, 'local chart has data').to.be.greaterThan(0)
        })
        logout()
        cy.then(() => expect(externalRequests, 'no external asset requests').to.deep.equal([]))
    })
})
