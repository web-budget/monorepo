import { flushPromises, mount } from '@vue/test-utils'
import { expect, vi, type Mock } from 'vitest'
import { h, type Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import { ApiError } from '@/api/client'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { createTestPlugins } from '@/test/mounting'
import type { ListCounts, PagedResponse, PageQuery, ProblemDetail } from '@/types'

const leaf: Component = { render: () => h('div') }

export function crudTestRoutes(name: string): RouteRecordRaw[] {
  return [
    { path: `/${name}`, name, component: leaf },
    { path: `/${name}/create`, name: `${name}.create`, component: leaf },
    { path: `/${name}/:id/update`, name: `${name}.update`, component: leaf },
    { path: `/${name}/:id/detail`, name: `${name}.detail`, component: leaf },
    { path: '/login', name: 'login', meta: { public: true }, component: leaf },
  ]
}

export function pageOf<T>(content: T[], totalElements = content.length): PagedResponse<T> {
  return { content, page: { size: 25, number: 0, totalElements, totalPages: 1 } }
}

export function problem(status: number, body: ProblemDetail = {}): ApiError {
  return new ApiError(body, status)
}

export async function settle() {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 25))
  await flushPromises()
}

export async function mountView(
  view: Component,
  routeName: string,
  props: Record<string, unknown> = {},
  initialState: Record<string, unknown> = {},
  location?: string,
  extraRoutes: RouteRecordRaw[] = [],
) {
  installZodErrorMap()
  const { router, plugins } = createTestPlugins({
    routes: [...crudTestRoutes(routeName), ...extraRoutes],
    stubActions: false,
    initialState,
  })
  if (location) {
    await router.push(location)
  }
  const wrapper = mount(view, { props, attachTo: document.body, global: { plugins } })
  await flushPromises()
  return { wrapper, router }
}

export function buttonWithText(wrapper: ReturnType<typeof mount>, text: string) {
  const button = wrapper
    .findAll('button')
    .find((candidate) => candidate.text().replace(/\s+\d+$/, '') === text)
  if (!button) {
    throw new Error(`no button "${text}"`)
  }
  return button
}

export async function chooseRowAction(
  wrapper: ReturnType<typeof mount>,
  rowIndex: number,
  label: string,
) {
  await wrapper
    .findAll('button[aria-label="Mais ações"]')
    [rowIndex]!.trigger('keydown', { key: 'Enter' })
  await flushPromises()
  const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!item) {
    throw new Error(`no menu item "${label}"`)
  }
  item.click()
  await flushPromises()
}

export function useCompactViewport(compact: boolean) {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: compact,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }) as MediaQueryList
}

export const FULL_COUNTS = { active: 4, inactive: 1, total: 5 }

export function serveListing<T, K extends string>(
  api: {
    findAll: (query: PageQuery) => Promise<PagedResponse<T>>
    counts: (query: PageQuery) => Promise<ListCounts<K>>
  },
  content: T[],
  total = content.length,
  counts: Record<string, number> = FULL_COUNTS,
) {
  vi.mocked(api.findAll).mockResolvedValue(pageOf(content, total))
  vi.mocked(api.counts).mockResolvedValue(counts as Awaited<ListCounts<K>>)
}

export function listingCalls(findAll: Mock<(query: PageQuery) => Promise<unknown>>) {
  return findAll.mock.calls.map(([query]) => query).filter((query) => query.size !== 1)
}

export function namedTestRoutes(...names: string[]): RouteRecordRaw[] {
  return names.map((name) => ({
    path: `/__${name}${name.endsWith('detail') || name.endsWith('update') || name.endsWith('draft') ? '/:id' : ''}`,
    name,
    component: leaf,
  }))
}

export function stateOf(wrapper: ReturnType<typeof mount>) {
  return ['empty', 'no-result', 'error'].find((kind) =>
    wrapper.find(`[data-state="${kind}"]`).exists(),
  )
}

function follows(first: Element, second: Element) {
  return Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)
}

export function expectStandardBar(wrapper: ReturnType<typeof mount>, tabs: string[]) {
  const card = wrapper.find('[data-slot="filter-card"]')
  expect(card.exists()).toBe(true)
  const tabButtons = card.findAll('[aria-pressed]')
  expect(tabButtons.map((button) => button.text().replace(/\s+\d+$/, ''))).toEqual(tabs)
  const search = card.find('input[type="search"]')
  const clear = buttonWithText(wrapper, 'Limpar')
  expect(card.element.contains(clear.element)).toBe(true)
  expect(follows(tabButtons[0]!.element, search.element)).toBe(true)
  expect(follows(search.element, clear.element)).toBe(true)
  expect(clear.attributes('disabled')).toBeDefined()
}

export async function expectLimparToDefault(
  wrapper: ReturnType<typeof mount>,
  router: ReturnType<typeof createTestPlugins>['router'],
  findAll: Mock<(query: PageQuery) => Promise<unknown>>,
  tabs: { other: string; initial: string },
) {
  await buttonWithText(wrapper, tabs.other).trigger('click')
  await settle()
  await wrapper.find('input').setValue('abc')
  expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeUndefined()
  const searches = listingCalls(findAll).length

  await buttonWithText(wrapper, 'Limpar').trigger('click')
  await settle()

  expect(listingCalls(findAll)).toHaveLength(searches + 1)
  expect(listingCalls(findAll).slice(-1)[0]!.filter ?? '').toBe('')
  expect((wrapper.find('input').element as HTMLInputElement).value).toBe('')
  expect(buttonWithText(wrapper, tabs.initial).attributes('aria-pressed')).toBe('true')
  expect(router.currentRoute.value.query).toEqual({})
  expect(buttonWithText(wrapper, 'Limpar').attributes('disabled')).toBeDefined()
  return listingCalls(findAll).slice(-1)[0]!
}

export function barFilterButton(wrapper: ReturnType<typeof mount>, label: string) {
  const button = wrapper
    .findAll('button[data-slot="bar-filter"]')
    .find((candidate) => candidate.find('span').text() === label)
  if (!button) {
    throw new Error(`no bar filter "${label}"`)
  }
  return button
}

export async function chooseBarOption(
  wrapper: ReturnType<typeof mount>,
  label: string,
  option: string,
) {
  const button = barFilterButton(wrapper, label)
  if (button.attributes('aria-expanded') !== 'true') {
    await button.trigger('click')
    await flushPromises()
  }
  const item = [
    ...document.body.querySelectorAll<HTMLElement>('[data-slot="bar-filter-option"]'),
  ].find((candidate) => candidate.textContent?.trim().startsWith(option))
  if (!item) {
    throw new Error(`no option "${option}" in "${label}"`)
  }
  item.click()
  await flushPromises()
}

export function propsOf(component: { props: () => object }) {
  return component.props() as Record<string, unknown>
}
