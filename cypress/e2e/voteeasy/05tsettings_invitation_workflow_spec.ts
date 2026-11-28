import { loginAsTenantAdmin, logout, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy invitation settings', () => {
    voteEasyIt('Perform login/logout as tenant admin for invitation settings',
        ['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw'], (env) => {
        loginAsTenantAdmin(env)
        // TODO: create a tenant with usertoken.count.max = 10 and verify its token count.
        logout()
    })
})
