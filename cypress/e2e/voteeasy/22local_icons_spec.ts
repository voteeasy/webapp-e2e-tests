import { login, loginAsTenantAdmin, logout, tenantAdminKeys, voteEasyIt } from '../../support/voteeasy'

const fontCss = '/css/vendor/fontawesome/css/all.min.css'
const flagCss = '/css/vendor/flag-icons/css/flag-icons.min.css'

function assertDropdownLayout(selector: string): void {
    cy.get(selector).should(($toggle) => {
        const toggle = $toggle[0]
        const icon = toggle.querySelector('i')!
        const label = toggle.querySelector('span')!
        expect(icon.textContent, 'icon contains no label').to.eq('')
        expect(label, 'separate text label').not.to.eq(null)
        const view = toggle.ownerDocument.defaultView!
        const style = view.getComputedStyle(toggle)
        const caret = view.getComputedStyle(toggle, '::after')
        const iconBox = icon.getBoundingClientRect()
        const labelBox = label.getBoundingClientRect()
        const toggleBox = toggle.getBoundingClientRect()
        const caretWidth = parseFloat(caret.width) + (caret.boxSizing === 'border-box' ? 0
            : parseFloat(caret.borderLeftWidth) + parseFloat(caret.borderRightWidth))
        const caretLeft = toggleBox.right - parseFloat(style.paddingRight) - caretWidth
        expect(labelBox.left, 'label follows icon').to.be.at.least(iconBox.right)
        expect(caretLeft, 'caret follows the complete label').to.be.greaterThan(labelBox.right)
        expect(view.getComputedStyle(label).fontFamily, 'label uses the text font').not.to.contain('Font Awesome')
    })
}

function assertAdminMenuColour(colour: string): void {
    cy.get('#navbarDropdownAdmin').should('have.css', 'color', colour)
    cy.get('#navbarDropdownAdmin > i').should('have.css', 'color', colour)
    cy.get('#navbarDropdownAdmin > span').should('have.css', 'color', colour)
    cy.get('#navbarDropdownAdmin').should(($toggle) => {
        const toggle = $toggle[0]
        expect(toggle.ownerDocument.defaultView!.getComputedStyle(toggle, '::after').borderTopColor,
            'dropdown arrow uses the role colour').to.eq(colour)
    })
}

describe('VoteEasy locally served icons', () => {
    voteEasyIt('Colour the superadmin menu red without overlapping its dropdown arrow', [...tenantAdminKeys], (env) => {
        loginAsTenantAdmin(env)
        assertDropdownLayout('#navbarDropdownAdmin')
        assertAdminMenuColour('rgb(178, 34, 34)')
        cy.get('#navbarDropdownAdmin').click().should('have.attr', 'aria-expanded', 'true')
        assertAdminMenuColour('rgb(178, 34, 34)')
        cy.get('#navbarDropdownAdmin').parent().find('.dropdown-menu').should('be.visible')
        cy.get('#navbarDropdownAdmin').click()
        logout()
    })
    voteEasyIt('Keep administrator menu labels and dropdown arrows separate',
        ['app_url', 'tenant', 'admin_user', 'admin_pw'], (env) => {
            login(env.app_url, env.tenant, env.admin_user, env.admin_pw)
            assertAdminMenuColour('rgb(237, 155, 87)')
            for (const width of [768, 1024, 1440]) {
                cy.viewport(width, 900)
                for (const selector of ['#navbarDropdown', '#navbarDropdownAdmin']) {
                    assertDropdownLayout(selector)
                    cy.get(selector).click().should('have.attr', 'aria-expanded', 'true')
                    cy.get(selector).parent().find('.dropdown-menu').should('be.visible')
                    assertAdminMenuColour('rgb(237, 155, 87)')
                    cy.get(selector).click().should('have.attr', 'aria-expanded', 'false')
                }
            }
            logout()
        })

    voteEasyIt('Render icons and language flags without an icon CDN',
        ['app_url', 'tenant', 'regular_user', 'regular_pw'], (env) => {
            // Fail if the page regresses to the former icon CDNs. Other libraries are out of scope.
            cy.intercept('https://use.fontawesome.com/**', { forceNetworkError: true })
            cy.intercept('https://cdn.jsdelivr.net/npm/flag-icon*/**', { forceNetworkError: true })
            for (const path of [fontCss, flagCss,
                '/css/vendor/fontawesome/webfonts/fa-solid-900.woff2',
                '/css/vendor/fontawesome/webfonts/fa-regular-400.woff2',
                '/css/vendor/flag-icons/flags/1x1/de.svg', '/css/vendor/flag-icons/flags/1x1/gb.svg']) {
                cy.request({ url: env.app_url + path, followRedirect: false }).its('status').should('eq', 200)
            }
            login(env.app_url, env.tenant, env.regular_user, env.regular_pw)
            for (const path of [fontCss, flagCss]) {
                cy.get(`head link[href$="${path}"]`).should('have.attr', 'rel', 'stylesheet')
            }
            cy.get('head link[rel="stylesheet"]').each(($link) => {
                const href = $link.attr('href') || ''
                if (/fontawesome|flag-icon/.test(href)) {
                    expect(new URL(href, env.app_url).origin, 'icon stylesheet is local')
                        .to.eq(new URL(env.app_url).origin)
                }
            })
            cy.document().then(async (document) => {
                // Exercise both font weights, including legacy names retained by the upgrade.
                for (const [classes, weight] of [['fas fa-swimmer', 900], ['far fa-keyboard', 400]] as const) {
                    const icon = document.createElement('i')
                    icon.className = classes
                    document.body.appendChild(icon)
                    try {
                        const style = document.defaultView!.getComputedStyle(icon, '::before')
                        expect(style.content, classes).not.to.be.oneOf(['none', 'normal', '""'])
                        const faces = await document.fonts.load(`${weight} 16px "Font Awesome 7 Free"`)
                        expect(faces.length, 'local icon font loaded').to.be.greaterThan(0)
                        expect(faces.every((face) => face.status === 'loaded')).to.eq(true)
                    } finally {
                        icon.remove()
                    }
                }
            })
            cy.get('#navbarDropdown').within(() => {
                cy.get('i').should('have.length', 1).and('have.text', '')
                cy.get('span').should('contain.text', 'Einstellungen').and(($label) => {
                    expect($label.css('font-family')).not.to.contain('Font Awesome')
                })
            })
            assertDropdownLayout('#navbarDropdown')
            cy.get('#navbarDropdown').click().should('have.attr', 'aria-expanded', 'true')
            cy.get('[aria-labelledby="navbarDropdown"]').should('be.visible')
            cy.get('[aria-labelledby="navbarDropdown"] a[href$="/settings/changeName"]').click()
            cy.get('#name').should('be.visible')
            cy.go('back')
            for (const country of ['de', 'gb']) {
                cy.get(`.fi.fi-${country}.fis`).should('have.length', 1).and(($flag) => {
                    const background = $flag.css('background-image')
                    expect(background).to.contain(`/css/vendor/flag-icons/flags/1x1/${country}.svg`)
                    expect(background).to.contain(new URL(env.app_url).origin)
                })
            }
            logout()
        })
})
