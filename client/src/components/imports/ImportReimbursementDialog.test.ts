import { deferred } from '@/test/deferred'
import { isHandled } from '@/utils/handledErrors'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importsApi } from '@/api/imports'
import ImportReimbursementDialog from '@/components/imports/ImportReimbursementDialog.vue'
import { pickComboboxValue } from '@/test/combobox'
import { problem, settle } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import type { ClassificationListView, CostCenterListView, ImportView } from '@/types'

vi.mock('@/api/imports')

const costCenters = [
  { id: 'cc-1', name: 'Casa', fullName: 'Casa', active: true },
  { id: 'cc-2', name: 'Saúde', fullName: 'Saúde', active: true },
] as CostCenterListView[]
const classifications = [
  { id: 'cl-1', name: 'Mercado', type: 'EXPENSE', active: true },
  { id: 'cl-2', name: 'Reembolsos', type: 'INCOME', active: true },
] as ClassificationListView[]

const defaults = {
  name: 'Reembolso da fatura Visa, novembro',
  costCenter: { id: 'cc-1', name: 'Casa', fullName: 'Casa' },
  classification: { id: 'cl-2', name: 'Reembolsos', type: 'INCOME' as const },
}

function item(overrides: Partial<ImportView> = {}): ImportView {
  return {
    id: 'i-1',
    target: 'CARD',
    reimbursement: null,
    reimbursementDefaults: defaults,
    ...overrides,
  } as ImportView
}

async function render(current = item(), open = true) {
  installZodErrorMap()
  const { plugins } = createTestPlugins({ stubActions: false })
  const wrapper = mount(ImportReimbursementDialog, {
    props: { open: false, item: current, costCenters, classifications },
    attachTo: document.body,
    global: { plugins },
  })
  await wrapper.setProps({ open })
  await flushPromises()
  return wrapper
}

function input(name: string) {
  return document.body.querySelector<HTMLInputElement>(`[name="${name}"]`)!
}

async function type(name: string, value: string) {
  const element = input(name)
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('blur'))
  await flushPromises()
}

async function submit() {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

function button(text: string) {
  return [...document.body.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === text,
  )!
}

const saved = item({
  reimbursement: {
    name: 'Reembolso exemplo',
    value: 120,
    costCenter: { id: 'cc-2', name: 'Saúde', fullName: 'Saúde' },
    classification: { id: 'cl-2', name: 'Reembolsos', type: 'INCOME' },
    movement: null,
    state: null,
  },
})

describe('ImportReimbursementDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  it('stays closed until it is opened', async () => {
    await render(item(), false)

    expect(document.body.querySelector('form')).toBeNull()
  })

  it('opens empty of value and filled with the defaults when informing', async () => {
    await render()

    expect(document.body.querySelector('h2')!.textContent).toBe('Reembolso')
    expect(input('name').value).toBe('Reembolso da fatura Visa, novembro')
    expect(input('value').value).toBe('')
    expect(document.body.textContent).toContain('Casa')
    expect(document.body.textContent).toContain('Reembolsos')
  })

  it('opens with nothing chosen when the card has no defaults', async () => {
    await render(item({ reimbursementDefaults: null }))

    expect(input('name').value).toBe('')
    expect(document.body.textContent).toContain('Escolher')
  })

  it('opens with nothing chosen when the defaults have no cost center and classification', async () => {
    await render(
      item({ reimbursementDefaults: { name: 'Padrão', costCenter: null, classification: null } }),
    )

    expect(input('name').value).toBe('Padrão')
    expect(document.body.textContent).toContain('Escolher')
  })

  it('opens with the saved reimbursement when editing', async () => {
    await render(saved)

    expect(document.body.querySelector('h2')!.textContent).toBe('Editar reembolso')
    expect(input('name').value).toBe('Reembolso exemplo')
    expect(input('value').value).toBe('120,00')
  })

  it('opens blank and asks for the choice when the saved cost center is no longer active', async () => {
    await render(
      item({
        reimbursement: {
          ...saved.reimbursement!,
          costCenter: { id: 'cc-gone', name: 'Antigo', fullName: 'Antigo' },
        },
      }),
    )

    expect(document.body.textContent).toContain('Escolher')
    expect(document.body.textContent).not.toContain('Antigo')

    await submit()

    expect(importsApi.saveReimbursement).not.toHaveBeenCalled()
  })

  it('offers only income classifications', async () => {
    await render()

    const options = document.body.querySelector('[data-slot="reimbursement-dialog"]')!.textContent
    expect(options).not.toContain('Mercado')
  })

  it('asks for the value before saving anything', async () => {
    await render()

    await submit()

    expect(importsApi.saveReimbursement).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('refuses a value that is not above zero', async () => {
    await render()

    await type('value', '0')
    await submit()

    expect(importsApi.saveReimbursement).not.toHaveBeenCalled()
    const value = input('value').closest('[data-slot="form-item"]')!
    expect(value.querySelector('[data-slot="form-message"]')!.textContent).toContain(
      'Informe um valor maior que 0',
    )
  })

  it('saves the reimbursement and closes', async () => {
    vi.mocked(importsApi.saveReimbursement).mockResolvedValue(saved)
    const wrapper = await render()

    await type('value', '12000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-2')
    await flushPromises()
    await submit()

    expect(importsApi.saveReimbursement).toHaveBeenCalledWith('i-1', {
      name: 'Reembolso da fatura Visa, novembro',
      value: 120,
      costCenter: 'cc-2',
      classification: 'cl-2',
    })
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('marks the value when it is more than the invoice and keeps the dialog open', async () => {
    vi.mocked(importsApi.saveReimbursement).mockRejectedValue(
      problem(422, {
        error: 'import-reimbursement-exceeds-invoice',
        parameters: { value: 5200, invoiceAfterSave: 1204.15 },
      } as never),
    )
    const wrapper = await render()

    await type('value', '520000')
    await submit()

    expect(document.body.textContent!.replace(/\s/g, ' ')).toContain('No máximo R$ 1.204,15')
    expect(document.body.querySelector('[data-slot="server-error"]')).toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('writes the minus sign when the refunds leave the invoice below zero', async () => {
    vi.mocked(importsApi.saveReimbursement).mockRejectedValue(
      problem(422, {
        error: 'import-reimbursement-exceeds-invoice',
        parameters: { value: 5200, invoiceAfterSave: -40 },
      } as never),
    )
    await render()

    await type('value', '520000')
    await submit()

    expect(document.body.textContent!.replace(/\s/g, ' ')).toContain('No máximo −R$ 40,00')
  })

  it('shows any other error of the server at the top of the dialog', async () => {
    vi.mocked(importsApi.saveReimbursement).mockRejectedValue(
      problem(409, { error: 'concurrent-update' } as never),
    )
    const wrapper = await render()

    await type('value', '12000')
    await submit()

    expect(document.body.querySelector('[data-slot="server-error"]')).not.toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('clears the error of the server when it is opened again', async () => {
    vi.mocked(importsApi.saveReimbursement).mockRejectedValue(
      problem(409, { error: 'concurrent-update' } as never),
    )
    const wrapper = await render()

    await type('value', '12000')
    await submit()
    expect(document.body.querySelector('[data-slot="server-error"]')).not.toBeNull()
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()

    expect(document.body.querySelector('[data-slot="server-error"]')).toBeNull()
  })

  it('closes from the cancel button', async () => {
    const wrapper = await render()

    button('Cancelar').dispatchEvent(new MouseEvent('click', { bubbles: true }))

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

describe('ImportReimbursementDialog answered late', () => {
  const refusal = () =>
    problem(422, {
      error: 'import-reimbursement-exceeds-invoice',
      parameters: { value: 5200, invoiceAfterSave: 1204.15 },
    } as never)

  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
  })

  async function saving() {
    const late = deferred<ImportView>()
    vi.mocked(importsApi.saveReimbursement).mockReturnValue(late.promise)
    const wrapper = await render(item({ fileName: 'fatura-exemplo.ofx' }))
    await type('value', '12000')
    pickComboboxValue(wrapper, 'costCenter', 'cc-2')
    await flushPromises()
    await submit()
    return { wrapper, late }
  }

  it.each([
    ['failure', () => problem(500), 'Tente novamente'],
    ['refusal', refusal, '1.204,15'],
  ])('hands the page the %s after the cancel', async (_, failure, expected) => {
    const { wrapper, late } = await saving()
    await wrapper.setProps({ open: false })

    late.reject(failure())
    await flushPromises()

    const message = wrapper.emitted<[string[]]>('failed')![0]![0][0]!.replace(/\s/g, ' ')
    expect(message).toContain('fatura-exemplo.ofx: ')
    expect(message).toContain(expected)
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it.each([
    ['failure', () => problem(500)],
    ['refusal', refusal],
  ])('leaves the %s to the general notice after the screen was left', async (_, failure) => {
    const { wrapper, late } = await saving()
    const error = failure()
    wrapper.unmount()

    late.reject(error)
    await flushPromises()

    expect(isHandled(error)).toBe(false)
  })

  it('does not close again what was cancelled when the saving answers', async () => {
    const { wrapper, late } = await saving()
    await wrapper.setProps({ open: false })

    late.resolve(saved)
    await flushPromises()

    expect(wrapper.emitted('close')).toBeUndefined()
  })
})
