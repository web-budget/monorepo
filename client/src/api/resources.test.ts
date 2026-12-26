import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import { apiClient } from './client'
import { accountsApi } from './accounts'
import { authApi } from './auth'
import { cardsApi } from './cards'
import { classificationsApi } from './classifications'
import { costCentersApi } from './costCenters'
import {
  financialCardsApi,
  financialClassificationsApi,
  financialCostCentersApi,
} from './financialLookups'
import { financialPeriodsApi } from './financialPeriods'
import { invoicesApi } from './invoices'
import { mailSettingsApi } from './mailSettings'
import { movementsApi } from './movements'
import { recurringMovementsApi } from './recurringMovements'
import { settingsApi } from './settings'
import { usersApi } from './users'
import { walletsApi } from './wallets'

interface CrudResource {
  findAll(query: object): Promise<unknown>
  findById(id: string): Promise<unknown>
  create(form: object): Promise<string>
  update(id: string, form: object): Promise<unknown>
  remove(id: string): Promise<void>
}

const originalAdapter = apiClient.defaults.adapter
let requests: InternalAxiosRequestConfig[]

beforeEach(() => {
  requests = []
  apiClient.defaults.adapter = (config) => {
    requests.push(config)
    return Promise.resolve({
      data: { served: true },
      status: 200,
      statusText: 'OK',
      headers: { location: 'http://localhost/private/v1/resource/new-id' },
      config,
    })
  }
})

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
})

function lastRequest() {
  const request = requests[requests.length - 1] as InternalAxiosRequestConfig
  return {
    method: request.method,
    url: request.url,
    params: request.params as unknown,
    data: typeof request.data === 'string' ? (JSON.parse(request.data) as unknown) : undefined,
  }
}

describe('authApi', () => {
  it('logs in with a JSON body and reads a 200 as a session', async () => {
    await expect(authApi.login({ email: 'a@b.c', password: 'secret' })).resolves.toEqual({
      kind: 'authenticated',
      session: { served: true },
    })
    expect(lastRequest()).toMatchObject({
      method: 'post',
      url: '/auth/login',
      data: { email: 'a@b.c', password: 'secret' },
    })
  })

  it.each([
    ['needs_enrollment', { kind: 'needs_enrollment' }],
    ['needs_totp', { kind: 'needs_totp' }],
  ])('reads a 202 %s as a pending step', async (status, outcome) => {
    apiClient.defaults.adapter = (config) =>
      Promise.resolve({
        data: { status },
        status: 202,
        statusText: 'Accepted',
        headers: {},
        config,
      })

    await expect(authApi.login({ email: 'a@b.c', password: 'secret' })).resolves.toEqual(outcome)
    await expect(authApi.linkGoogle({ linkToken: 't', password: 'secret' })).resolves.toEqual(
      outcome,
    )
  })

  it('links a Google account', async () => {
    await expect(
      authApi.linkGoogle({ linkToken: 't', password: 'secret', totpCode: '123456' }),
    ).resolves.toEqual({ kind: 'authenticated', session: { served: true } })
    expect(lastRequest()).toMatchObject({
      method: 'post',
      url: '/auth/google/link',
      data: { linkToken: 't', password: 'secret', totpCode: '123456' },
    })
  })

  it('registers an account', async () => {
    const request = { name: 'Ana', email: 'a@b.c', password: 'Secret123' }

    await expect(authApi.register(request)).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'post', url: '/auth/register', data: request })
  })

  it('enrolls and verifies the TOTP', async () => {
    await expect(authApi.enrollTotp({ email: 'a@b.c', password: 'p' })).resolves.toEqual({
      served: true,
    })
    expect(lastRequest()).toMatchObject({ method: 'post', url: '/auth/totp/enroll' })
    await expect(
      authApi.verifyTotp({ email: 'a@b.c', password: 'p', code: '123456' }),
    ).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'post',
      url: '/auth/totp/verify',
      data: { email: 'a@b.c', password: 'p', code: '123456' },
    })
  })

  it('lists and revokes the trusted devices', async () => {
    await expect(authApi.findTrustedDevices()).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: '/auth/trusted-devices' })
    await expect(authApi.revokeTrustedDevice('d-1')).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'delete', url: '/auth/trusted-devices/d-1' })
    await expect(authApi.revokeAllTrustedDevices()).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'delete', url: '/auth/trusted-devices' })
  })

  it('fetches the current session', async () => {
    await expect(authApi.fetchSession()).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: '/auth/session' })
  })

  it('logs out', async () => {
    await expect(authApi.logout()).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'post', url: '/auth/logout' })
  })
})

describe('accountsApi', () => {
  it('activates an account', async () => {
    const form = { token: 't', email: 'a@b.c' }

    await expect(accountsApi.activate(form)).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'patch', url: '/accounts/activate', data: form })
  })

  it('requests a password recovery', async () => {
    const form = { email: 'a@b.c' }

    await expect(accountsApi.forgotPassword(form)).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({
      method: 'patch',
      url: '/accounts/forgot-password',
      data: form,
    })
  })

  it('recovers a password', async () => {
    const form = { token: 't', email: 'a@b.c', password: 'p' }

    await expect(accountsApi.recoverPassword(form)).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({
      method: 'patch',
      url: '/accounts/recover-password',
      data: form,
    })
  })
})

describe.each([
  ['walletsApi', walletsApi as unknown as CrudResource, '/registration/wallets'],
  ['cardsApi', cardsApi as unknown as CrudResource, '/registration/cards'],
  ['costCentersApi', costCentersApi as unknown as CrudResource, '/registration/cost-centers'],
  [
    'classificationsApi',
    classificationsApi as unknown as CrudResource,
    '/registration/classifications',
  ],
])('%s', (_name, resource, path) => {
  it('lists a page with the query as parameters', async () => {
    const query = { filter: 'x', status: 'ACTIVE', page: 1, size: 25, sort: 'name,asc' }

    await expect(resource.findAll(query)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: path, params: query })
  })

  it('finds one by id', async () => {
    await expect(resource.findById('id-1')).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: `${path}/id-1` })
  })

  it('creates and returns the id from the location header', async () => {
    await expect(resource.create({ name: 'New' })).resolves.toBe('new-id')
    expect(lastRequest()).toMatchObject({ method: 'post', url: path, data: { name: 'New' } })
  })

  it('updates and returns the view', async () => {
    await expect(resource.update('id-1', { name: 'Edited' })).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'put',
      url: `${path}/id-1`,
      data: { name: 'Edited' },
    })
  })

  it('removes by id', async () => {
    await expect(resource.remove('id-1')).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'delete', url: `${path}/id-1` })
  })
})

describe('financialPeriodsApi', () => {
  const path = '/financial/financial-periods'

  it('lists, finds, updates and removes like the other resources', async () => {
    const query = { filter: 'x', status: 'OPEN', page: 1, size: 25, sort: 'name,asc' }
    const resource = financialPeriodsApi as unknown as CrudResource

    await expect(resource.findAll(query)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: path, params: query })
    await expect(resource.findById('id-1')).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: `${path}/id-1` })
    await expect(resource.update('id-1', { name: 'Edited' })).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'put', url: `${path}/id-1` })
    await expect(resource.remove('id-1')).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({ method: 'delete', url: `${path}/id-1` })
  })

  it('creates and returns the id from the location header with the recurring launch report', async () => {
    const recurringLaunch = { launched: [], skipped: [] }
    apiClient.defaults.adapter = (config) => {
      requests.push(config)
      return Promise.resolve({
        data: { recurringLaunch },
        status: 201,
        statusText: 'Created',
        headers: { location: 'http://localhost/private/v1/resource/new-id' },
        config,
      })
    }

    await expect(
      financialPeriodsApi.create({ name: 'New', startingAt: '2026-01-01', endingAt: '2026-01-31' }),
    ).resolves.toEqual({ id: 'new-id', recurringLaunch })
    expect(lastRequest()).toMatchObject({ method: 'post', url: path, data: { name: 'New' } })
  })
})

describe('financialPeriodsApi.findResult', () => {
  it('reads the result of the period', async () => {
    await expect(financialPeriodsApi.findResult('id-1')).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/financial-periods/id-1/result',
    })
  })
})

describe('counts of the lists', () => {
  const query = { filter: 'x', status: 'ALL' }

  it.each([
    ['walletsApi', walletsApi, '/registration/wallets/counts'],
    ['cardsApi', cardsApi, '/registration/cards/counts'],
    ['costCentersApi', costCentersApi, '/registration/cost-centers/counts'],
    ['classificationsApi', classificationsApi, '/registration/classifications/counts'],
    ['financialPeriodsApi', financialPeriodsApi, '/financial/financial-periods/counts'],
  ])('%s reads them with the query as parameters', async (_name, resource, path) => {
    await expect(resource.counts(query)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: path, params: query })
  })

  it('usersApi reads them for every status', async () => {
    await expect(usersApi.counts(query)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/administration/users/counts',
      params: query,
    })
  })

  it('usersApi sends an approval status as userStatus', async () => {
    await usersApi.counts({ status: 'PENDING' })

    expect(lastRequest().params).toEqual({ status: 'ALL', userStatus: 'PENDING' })
  })

  it('invoicesApi joins the statuses', async () => {
    await expect(invoicesApi.counts({ statuses: ['OPEN', 'PAID'] })).resolves.toEqual({
      served: true,
    })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/invoices/counts',
      params: { statuses: 'OPEN,PAID' },
    })
  })

  it('movementsApi joins the statuses and the periods', async () => {
    await expect(
      movementsApi.counts({ statuses: ['OPEN', 'PAID'], financialPeriods: ['p-1', 'p-2'] }),
    ).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/movements/counts',
      params: { statuses: 'OPEN,PAID', financialPeriods: 'p-1,p-2' },
    })
  })

  it('recurringMovementsApi joins the value kinds and the cards', async () => {
    await expect(
      recurringMovementsApi.counts({ valueKinds: ['FIXED', 'VARIABLE'], cards: ['c-1', 'c-2'] }),
    ).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/recurring-movements/counts',
      params: { valueKinds: 'FIXED,VARIABLE', cards: 'c-1,c-2' },
    })
  })
})

describe('settingsApi', () => {
  it('reads the settings of the instance', async () => {
    await expect(settingsApi.find()).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: '/administration/settings' })
  })

  it('replaces the settings of the instance and returns the saved view', async () => {
    await expect(settingsApi.update({ reserveMonths: 12 })).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'put',
      url: '/administration/settings',
      data: { reserveMonths: 12 },
    })
  })
})

describe('mailSettingsApi', () => {
  const form = {
    host: 'smtp.example.com',
    port: 587,
    security: 'STARTTLS' as const,
    username: 'sender',
    password: 'secret',
    fromAddress: 'alerts@example.com',
    fromName: null,
    replyToAddress: null,
  }

  it('reads the mail settings', async () => {
    await expect(mailSettingsApi.find()).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/administration/mail-settings',
    })
  })

  it('replaces the mail settings and returns the saved view', async () => {
    await expect(mailSettingsApi.update(form)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'put',
      url: '/administration/mail-settings',
      data: form,
    })
  })

  it('turns the sending on or off on its own endpoint', async () => {
    await expect(mailSettingsApi.updateEnabled(true)).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({
      method: 'patch',
      url: '/administration/mail-settings/enabled',
      data: { enabled: true },
    })
  })

  it('asks the server to send a test e-mail and resolves with nothing', async () => {
    await expect(mailSettingsApi.sendTest('ana@example.com')).resolves.toBeUndefined()
    expect(lastRequest()).toMatchObject({
      method: 'post',
      url: '/administration/mail-settings/test',
      data: { recipient: 'ana@example.com' },
    })
  })
})

describe('financial lookups', () => {
  it('lists and finds the cards under the financial area', async () => {
    await expect(financialCardsApi.findAll({ status: 'ACTIVE', size: 100 })).resolves.toEqual({
      served: true,
    })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/cards',
      params: { status: 'ACTIVE', size: 100 },
    })
    await expect(financialCardsApi.findById('k-1')).resolves.toEqual({ served: true })
    expect(lastRequest()).toMatchObject({ method: 'get', url: '/financial/cards/k-1' })
  })

  it('lists the cost centers and the classifications under the financial area', async () => {
    await expect(financialCostCentersApi.findAll({ sort: 'fullName,asc' })).resolves.toEqual({
      served: true,
    })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/cost-centers',
      params: { sort: 'fullName,asc' },
    })
    await expect(financialClassificationsApi.findAll({ filter: 'mer' })).resolves.toEqual({
      served: true,
    })
    expect(lastRequest()).toMatchObject({
      method: 'get',
      url: '/financial/classifications',
      params: { filter: 'mer' },
    })
  })
})
