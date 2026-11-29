import { loginAsTenantAdmin, logout, voteEasyIt } from '../../support/voteeasy'

describe('VoteEasy invitation settings', () => {
    voteEasyIt('Perform login/logout as tenant admin for invitation settings',
        ['app_url', 'tenant_admin_tenant', 'tenant_admin_user', 'tenant_admin_pw'], (env) => {
        loginAsTenantAdmin(env)
        // TODO: create a tenant with usertoken.count.max = 10 and verify its token count.
        // 1. login as superadmin
        // 2. create a new tenant
        // 3. set usertoken.count.max = 11 for the freshly created tenant
        // 4. logout and login as the new tenant's admin
        // 5. go to invitation area (/settings/invitation/)
            // and make sure only 11 tokens are created (with status popup Neue Benutzernamen wurden angelegt.)
            // and verify that nutzbar: 11 - bereits eingelöst: 0 - deaktiviert: 0 is visible
        // 6. visit tsettings/properties/ and ensure that usertoken.count.max = 11 is visible
        // 7. Logout and remove the newly created tenant as superadmin
        logout()
    })
})
