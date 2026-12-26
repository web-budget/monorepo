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
  'en-US': ['404 = not-found', 'configuration = settings'],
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
    expect(screens().length).toBeGreaterThan(60)
    for (const { record, resolved } of screens()) {
      expect(record.name, record.path).toBeDefined()
      expect(resolved.name, record.path).toBe(record.name)
    }
  })

  it.each(['pt-BR', 'en-US'] as const)('gives every screen a title in %s', (locale) => {
    i18n.global.locale.value = locale

    for (const { record, resolved } of screens()) {
      const keys = titleKeys(resolved.matched)

      expect(keys, record.path).not.toHaveLength(0)
      for (const key of keys) {
        expect(lookup(catalogs[locale], key), `${record.path}: ${key}`).toBeTypeOf('string')
      }
      expect(documentTitle(resolved.matched), record.path).toMatch(/^.+ · webBudget$/)
    }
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
    ['/registration/wallets/abc/update', 'Carteiras › Editando · webBudget'],
    ['/financial/closing', 'Fechamento · webBudget'],
    ['/financial/invoices/purchases/abc/detail', 'Compras no cartão · webBudget'],
    ['/financial/balances/abc/compartments/abc/detail', 'Cofrinhos · webBudget'],
    ['/login', 'Entrar · webBudget'],
    ['/error/forbidden', 'Não autorizado · webBudget'],
  ])('titles %s as "%s"', (path, title) => {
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
