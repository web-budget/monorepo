import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import type { WatchHandle } from 'vue'
import { createMemoryHistory, createRouter, type RouteRecordNormalized } from 'vue-router'
import i18n from '@/locales'
import enUS from '@/locales/en_US.json'
import ptBR from '@/locales/pt_BR.json'
import router from '@/router'
import { documentTitle, installDocumentTitle, titleKeys } from '@/router/documentTitle'

const catalogs = { 'pt-BR': ptBR, 'en-US': enUS }

const acceptedDuplicates = {
  'pt-BR': ['404 = not-found'],
  'en-US': ['404 = not-found'],
}

function samplePath(record: RouteRecordNormalized): string {
  return record.path.replace(/:pathMatch\(\.\*\)\*/, 'does/not/exist').replace(/:\w+/g, 'abc')
}

function screens() {
  return router
    .getRoutes()
    .filter((record) => !record.redirect && !record.children.length && record.name !== 'start')
    .map((record) => ({ record, resolved: router.resolve(samplePath(record)) }))
}

function lookup(messages: object, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      messages,
    )
}

describe('title of every route', () => {
  it('walks every screen of the router by its name', () => {
    const unreachable = screens()
      .filter(({ record, resolved }) => !record.name || resolved.name !== record.name)
      .map(({ record }) => record.path)

    expect(screens().length).toBeGreaterThan(60)
    expect(unreachable).toEqual([])
  })

  it.each(['pt-BR', 'en-US'] as const)('gives every screen a title in %s', (locale) => {
    i18n.global.locale.value = locale

    const untitled = screens()
      .filter(({ resolved }) => {
        const keys = titleKeys(resolved.matched)
        return !keys.length || keys.some((key) => typeof lookup(catalogs[locale], key) !== 'string')
      })
      .map(({ record }) => record.path)
    const badlyFormed = screens()
      .map(({ resolved }) => documentTitle(resolved.matched))
      .filter((title) => !/^.+ · webBudget$/.test(title))

    expect(untitled).toEqual([])
    expect(badlyFormed).toEqual([])
  })

  it.each(['pt-BR', 'en-US'] as const)('tells the screens apart in %s', (locale) => {
    i18n.global.locale.value = locale
    const namesByTitle = new Map<string, string[]>()
    for (const { record, resolved } of screens()) {
      const title = documentTitle(resolved.matched)
      namesByTitle.set(title, [...(namesByTitle.get(title) ?? []), String(record.name)])
    }

    const duplicates = [...namesByTitle.values()]
      .filter((names) => names.length > 1)
      .map((names) => names.sort().join(' = '))

    expect(duplicates.sort()).toEqual(acceptedDuplicates[locale])
  })

  it.each([
    ['/registration', 'Cadastros · webBudget'],
    ['/registration/wallets', 'Carteiras · webBudget'],
    ['/configuration', 'Configurações · webBudget'],
    ['/configuration/settings', 'Parâmetros · webBudget'],
    ['/financial/invoices/purchases/create', 'Nova compra no cartão · webBudget'],
    ['/financial/invoices/purchases/abc/update', 'Editar compra · webBudget'],
    ['/registration/wallets/abc/update', 'Carteiras › Editando · webBudget'],
    ['/financial/closing', 'Fechamento · webBudget'],
    ['/financial/invoices/purchases/abc/detail', 'Compras no cartão · webBudget'],
    ['/financial/balances/abc/compartments/abc/detail', 'Cofrinhos · webBudget'],
    ['/login', 'Entrar · webBudget'],
    ['/error/forbidden', 'Não autorizado · webBudget'],
  ])('titles %s as "%s"', (path, title) => {
    i18n.global.locale.value = 'pt-BR'

    expect(documentTitle(router.resolve(path).matched)).toBe(title)
  })

  it.each([
    ['/configuration', 'Configuration · webBudget'],
    ['/configuration/settings', 'Settings · webBudget'],
    ['/financial/invoices/purchases/create', 'New card purchase · webBudget'],
    ['/financial/invoices/purchases/abc/update', 'Edit purchase · webBudget'],
  ])('titles %s as "%s" in English', (path, title) => {
    i18n.global.locale.value = 'en-US'

    expect(documentTitle(router.resolve(path).matched)).toBe(title)
  })
})

describe('document title', () => {
  let stop: WatchHandle | undefined

  afterEach(() => {
    stop?.()
    i18n.global.setLocaleMessage('pt-BR', ptBR)
    i18n.global.setLocaleMessage('en-US', enUS)
    document.title = ''
  })

  async function open() {
    const component = { render: () => null }
    const testRouter = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component },
        { path: '/login', component, meta: { title: 'login.title' } },
        { path: '/settings', component, meta: { breadcrumb: 'settings.menu' } },
      ],
    })
    stop = installDocumentTitle(testRouter)
    await testRouter.push('/login')
    await flushPromises()
    return testRouter
  }

  it('shows only the application name on a route without a title', async () => {
    const testRouter = await open()

    await testRouter.push('/')
    await flushPromises()

    expect(document.title).toBe('webBudget')
  })

  it('follows the navigation and the language', async () => {
    const testRouter = await open()

    expect(document.title).toBe('Entrar · webBudget')

    await testRouter.push('/settings')
    await flushPromises()

    expect(document.title).toBe('Parâmetros · webBudget')

    i18n.global.locale.value = 'en-US'
    await flushPromises()

    expect(document.title).toBe('Settings · webBudget')
  })

  it('keeps the title of the current screen when the navigation is cancelled', async () => {
    const testRouter = await open()
    testRouter.beforeEach(() => false)

    await testRouter.push('/settings')
    await flushPromises()

    expect(document.title).toBe('Entrar · webBudget')
  })

  it('never shows a raw key while no catalog has arrived', async () => {
    i18n.global.setLocaleMessage('pt-BR', {} as typeof ptBR)
    i18n.global.setLocaleMessage('en-US', {} as typeof ptBR)
    i18n.global.locale.value = 'en-US'

    await open()

    expect(document.title).toBe('webBudget')

    i18n.global.setLocaleMessage('en-US', enUS)
    await flushPromises()

    expect(document.title).toBe('Sign in · webBudget')
  })
})
