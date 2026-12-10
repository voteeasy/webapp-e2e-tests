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
        const openAdminPage = (path: string) => {
            cy.get('#navbarDropdownAdmin').click()
            cy.get(`[aria-labelledby="navbarDropdownAdmin"] a[href$="${path}"]`).click()
            cy.location('pathname').should('match', new RegExp(`${path}$`))
            cy.get('.navbar .nav-item.active > .nav-link').should('have.length', 1)
                .and('have.id', 'navbarDropdownAdmin').and('have.css', 'font-weight', '600')
        }
        openAdminPage('/settings/tenant/')
        // Opening and cancelling the dialog must not delete any baseline organisation.
        cy.get('button[data-bs-toggle="modal"]').first().click()
        cy.get('.modal.show').should('be.visible').find('.modal-dialog').should('have.css', 'transform', 'none')
        cy.get('.modal.show').find('button[data-bs-dismiss="modal"]').first().click()
        cy.get('.modal.show').should('not.exist')
        openAdminPage('/admin/cardinality')
        cy.get('#cardinality-chart').should('be.visible')
        cy.window().should((window) => {
            const chart = (window as unknown as { Chart: { getChart: (id: string) => { data: { datasets: { data: number[] }[] } } } }).Chart.getChart('cardinality-chart')
            expect(chart.data.datasets[0].data.length, 'local chart has data').to.be.greaterThan(0)
        })
        openAdminPage('/admin/version')
        cy.get('[data-cy="version-table"]').should('be.visible').and('have.css', 'background-color', 'rgb(255, 255, 255)')
        cy.get('[data-cy="version-table"] tbody td').should(($cells) => {
            expect($cells.length).to.be.greaterThan(0)
            $cells.each((_, cell) => {
                const style = cell.ownerDocument.defaultView!.getComputedStyle(cell)
                expect(style.borderBottomWidth, 'no divider below version cell').to.eq('0px')
            })
        })
        for (const path of ['/settings/tenant/overdue', '/tsettings/properties/', '/participation/members']) {
            openAdminPage(path)
        }
        cy.get('#navbarDropdown').click()
        cy.get('[aria-labelledby="navbarDropdown"] a[href$="/settings/changeName"]').click()
        cy.get('.navbar .nav-item.active > .nav-link').should('have.length', 1)
            .and('have.id', 'navbarDropdown').and('have.css', 'font-weight', '600')
        logout()
        cy.then(() => expect(externalRequests, 'no external asset requests').to.deep.equal([]))
    })
})
