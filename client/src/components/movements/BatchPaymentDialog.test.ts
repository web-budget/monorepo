import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invoicesApi } from '@/api/invoices'
import BatchPaymentDialog from '@/components/movements/BatchPaymentDialog.vue'
import { Select } from '@/components/ui/select'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { pageOf, problem, settle, useCompactViewport } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'
import type { BatchMovement } from '@/utils/batchPayment'

vi.mock('@/api/invoices')

const november = { id: 'p-11', name: 'Novembro de 2026', status: 'OPEN', expired: false } as const
const december = { id: 'p-12', name: 'Dezembro de 2026', status: 'OPEN', expired: false } as const

const water: BatchMovement = {
  id: 'm-1',
  name: 'Conta de água',
  type: 'EXPENSE',
  value: 100,
  estimated: false,
  dueDate: '2026-11-20',
  financialPeriod: november,
}
const power: BatchMovement = {
  id: 'm-2',
  name: 'Conta de luz',
  type: 'EXPENSE',
  value: 50,
  estimated: false,
  dueDate: '2026-12-05',
  financialPeriod: december,
}
const salary: BatchMovement = {
  id: 'm-3',
  name: 'Salário',
  type: 'INCOME',
  value: 8400,
  estimated: false,
  dueDate: '2026-11-05',
  financialPeriod: november,
}

const wallets = [
  { id: 'w-1', name: 'Conta corrente', bank: 'Banco Alfa', currentBalance: 1234.5 },
  { id: 'w-2', name: 'Poupança', currentBalance: 80 },
] as never[]
const cards = [{ id: 'k-1', name: 'Cartão Azul', lastFourDigits: '4821' }] as never[]

interface Options {
  open?: boolean
  refusals?: Record<string, string>
  messages?: string[]
  wallets?: never[]
  cards?: never[]
  balanceOf?: ReturnType<typeof vi.fn<(id: string) => Promise<number>>>
}

async function render(movements: BatchMovement[], options: Options = {}) {
  installZodErrorMap()
  const { plugins } = createTestPlugins()
  const wrapper = mount(BatchPaymentDialog, {
    props: {
      open: options.open ?? true,
      movements,
      wallets: options.wallets ?? wallets,
      cards: options.cards ?? cards,
      loading: false,
      messages: options.messages ?? [],
      refusals: options.refusals ?? {},
      balanceOf: options.balanceOf ?? vi.fn<() => Promise<number>>().mockResolvedValue(1000),
    },
    attachTo: document.body,
    global: { plugins },
  })
  await flushPromises()
  return wrapper
}

function field(label: string) {
  return document.body.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!
}

async function type(label: string, value: string) {
  const element = field(label)
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

function buttonWithText(text: string) {
  return [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === text,
  )
}

async function submit() {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

function summary() {
  return document.body.querySelector('[data-slot="payment-summary"]')!.textContent!
}

function lastSelect(wrapper: Awaited<ReturnType<typeof render>>) {
  const selects = wrapper.findAllComponents(Select)
  return selects[selects.length - 1]!
}

describe('BatchPaymentDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    useCompactViewport(false)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([{ id: 'i-1' }] as never[]))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('stays closed while not open', async () => {
    await render([water], { open: false })

    expect(document.body.querySelector('form')).toBeNull()
  })

  it('titles the dialog by the count, in the plural', async () => {
    await render([water, power])

    expect(document.body.textContent).toContain('Pagar 2 movimentos')
  })

  it('titles the dialog by the count, in the singular', async () => {
    await render([water])

    expect(document.body.textContent).toContain('Pagar 1 movimento')
  })

  it('titles an income batch as a receipt, without the way of paying', async () => {
    await render([salary])

    expect(document.body.textContent).toContain('Receber 1 movimento')
    expect(document.body.textContent).toContain('Valor recebido')
    expect(document.body.textContent).not.toContain('Pago por')
  })

  it('opens on today with the first wallet, one line per movement and the due date', async () => {
    await render([water, power])

    expect(document.body.querySelector<HTMLInputElement>('[name="paidOn"]')!.value).toBe(
      '21/11/2026',
    )
    expect(document.body.textContent).toMatch(/Conta corrente, Banco Alfa · saldo R\$\s?1\.234,50/)
    expect(document.body.querySelectorAll('[data-slot="batch-line"]')).toHaveLength(2)
    expect(document.body.textContent).toContain('Vence 20/11/2026')
    expect(field('Valor pago: Conta de água').value).toBe('100,00')
    expect(field('Desconto: Conta de água').value).toBe('0,00')
  })

  it('shows the server errors in the dialog', async () => {
    await render([water], { messages: ['O mesmo movimento está duas vezes no lote.'] })

    expect(document.body.querySelector('[data-slot="server-error"]')!.textContent).toContain(
      'duas vezes',
    )
  })

  it('fills the discount from the amount and the amount from the discount, per line', async () => {
    await render([water, power])

    await type('Valor pago: Conta de água', '9000')
    expect(field('Desconto: Conta de água').value).toBe('10,00')
    expect(field('Desconto: Conta de luz').value).toBe('0,00')

    await type('Desconto: Conta de luz', '500')
    expect(field('Valor pago: Conta de luz').value).toBe('45,00')
  })

  it('sums up the batch with the wallet balance', async () => {
    await render([water, power])
    await type('Desconto: Conta de água', '1000')

    expect(summary()).toMatch(/Saldo da carteira\s*R\$\s1\.000,00/)
    expect(summary()).toMatch(/Valor previsto\s*R\$\s150,00/)
    expect(summary()).toMatch(/Descontos\s*R\$\s10,00/)
    expect(summary()).toMatch(/Total pago\s*R\$\s140,00/)
    expect(summary()).toMatch(/Saldo depois\s*R\$\s860,00/)
  })

  it('adds an income batch to the balance', async () => {
    await render([salary])

    expect(summary()).toMatch(/Total recebido\s*R\$\s8\.400,00/)
    expect(summary()).toMatch(/Saldo depois\s*R\$\s9\.400,00/)
  })

  it('follows the wallet that is chosen and forgets the balance when it is cleared', async () => {
    const balanceOf = vi.fn<(id: string) => Promise<number>>().mockResolvedValue(500)
    const wrapper = await render([water], { balanceOf })

    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()
    expect(balanceOf).toHaveBeenCalledWith('w-2')

    lastSelect(wrapper).vm.$emit('update:modelValue', '')
    await flushPromises()
    expect(summary()).not.toContain('Saldo da carteira')
  })

  it('reads the balance again every time the dialog opens', async () => {
    const balanceOf = vi.fn<(id: string) => Promise<number>>().mockResolvedValue(1000)
    const wrapper = await render([water], { balanceOf })
    expect(balanceOf).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ open: false })
    await flushPromises()
    expect(balanceOf).toHaveBeenCalledTimes(1)

    await wrapper.setProps({ open: true })
    await flushPromises()
    expect(balanceOf).toHaveBeenCalledTimes(2)
    expect(balanceOf).toHaveBeenLastCalledWith('w-1')
  })

  it('hides the balance and shows the error when it cannot be read', async () => {
    await render([water], {
      balanceOf: vi.fn<() => Promise<number>>().mockRejectedValue(problem(500)),
    })

    expect(summary()).not.toContain('Saldo depois')
    expect(document.body.querySelector('[data-slot="server-error"]')).not.toBeNull()
  })

  it('flags an amount above the expected one and blocks the confirmation', async () => {
    const wrapper = await render([water])

    await type('Valor pago: Conta de água', '12000')

    expect(document.body.querySelector('[data-slot="line-issue"]')!.textContent).toContain(
      'Maior que o previsto.',
    )
    expect(buttonWithText('Confirmar')!.hasAttribute('disabled')).toBe(true)
    await submit()
    expect(wrapper.emitted('pay')).toBeUndefined()
  })

  it('asks for the amount and refuses a discount as big as the value', async () => {
    await render([water])

    await type('Valor pago: Conta de água', '')
    expect(document.body.querySelector('[data-slot="line-issue"]')!.textContent).toContain(
      'Campo obrigatório',
    )

    await type('Valor pago: Conta de água', '0')
    expect(document.body.querySelector('[data-slot="line-issue"]')!.textContent).toContain(
      'O desconto precisa ser menor que o valor.',
    )
  })

  it('asks for the wallet before paying', async () => {
    const wrapper = await render([water])
    lastSelect(wrapper).vm.$emit('update:modelValue', '')
    await flushPromises()

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('emits the batch with the common fields and each line discount', async () => {
    const wrapper = await render([water, power])
    await type('Valor pago: Conta de luz', '4500')

    await submit()

    expect(wrapper.emitted('pay')).toEqual([
      [
        {
          wallet: 'w-1',
          paidOn: '2026-11-21',
          movements: [
            { id: 'm-1', discount: 0 },
            { id: 'm-2', discount: 5 },
          ],
        },
        { receiving: false, total: 145, walletName: 'Conta corrente', cardName: undefined },
      ],
    ])
  })

  it('pays an income batch into the wallet', async () => {
    const wrapper = await render([salary])

    await submit()

    expect(wrapper.emitted('pay')![0]![1]).toMatchObject({ receiving: true, total: 8400 })
  })

  it('pays on a card, naming the invoice by the months of the periods', async () => {
    await render([water, power])
    document.body.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click()
    await flushPromises()

    expect(summary()).toContain('Cartão Azul, Novembro e Dezembro')
    expect(summary()).not.toContain('Saldo da carteira')
    expect(invoicesApi.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ card: 'k-1', financialPeriod: 'p-12' }),
    )
  })

  it('brings the default wallet back after going to the card and returning', async () => {
    const wrapper = await render([water])
    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    document.body.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click()
    await flushPromises()
    buttonWithText('Carteira')!.click()
    await flushPromises()

    expect(lastSelect(wrapper).props('modelValue')).toBe('w-1')
  })

  it('brings the default card back after going to the wallet and returning', async () => {
    const wrapper = await render([water], {
      cards: [
        { id: 'k-1', name: 'Cartão Azul', lastFourDigits: '4821' },
        { id: 'k-2', name: 'Cartão Verde', lastFourDigits: '1177' },
      ] as never[],
    })
    document.body.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click()
    await flushPromises()
    lastSelect(wrapper).vm.$emit('update:modelValue', 'k-2')
    await flushPromises()

    buttonWithText('Carteira')!.click()
    await flushPromises()
    buttonWithText('Cartão de crédito')!.click()
    await flushPromises()

    expect(lastSelect(wrapper).props('modelValue')).toBe('k-1')
  })

  it('emits a card payment', async () => {
    const wrapper = await render([water])
    document.body.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click()
    await flushPromises()

    await submit()

    expect(wrapper.emitted('pay')![0]).toEqual([
      { card: 'k-1', paidOn: '2026-11-21', movements: [{ id: 'm-1', discount: 0 }] },
      { receiving: false, total: 100, walletName: undefined, cardName: 'Cartão Azul' },
    ])
  })

  it('blocks the confirmation when a card has no open invoice for some period', async () => {
    vi.mocked(invoicesApi.findAll).mockImplementation(async ({ financialPeriod }) =>
      pageOf(financialPeriod === 'p-12' ? [] : ([{ id: 'i-1' }] as never[])),
    )
    await render([water, power])
    document.body.querySelector<HTMLButtonElement>('[aria-pressed="false"]')!.click()
    await flushPromises()

    expect(document.body.querySelector('[data-slot="no-open-invoice"]')!.textContent).toContain(
      'Não há fatura aberta de Cartão Azul em Dezembro',
    )
    expect(buttonWithText('Confirmar')!.hasAttribute('disabled')).toBe(true)
  })

  it('opens with no wallet and no card when there are none', async () => {
    const wrapper = await render([water], { wallets: [], cards: [] })

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('marks the refused lines with their messages and tells how many', async () => {
    await render([water, power], {
      refusals: { 'm-1': 'movement-already-paid', 'm-2': 'something-new' },
    })

    expect(document.body.querySelector('[data-slot="batch-refused"]')!.textContent).toContain(
      'Nenhum movimento foi pago',
    )
    expect(document.body.querySelector('[data-slot="batch-refused"]')!.textContent).toContain(
      '2 linhas têm um problema',
    )
    const messages = [...document.body.querySelectorAll('[data-slot="line-refusal"]')].map(
      (element) => element.textContent!.trim(),
    )
    expect(messages).toEqual(['Este movimento já foi pago.', 'Este movimento não pôde ser pago.'])
  })

  it('uses the singular for a single refused line', async () => {
    await render([water], { refusals: { 'm-1': 'no-open-invoice' } })

    expect(document.body.querySelector('[data-slot="batch-refused"]')!.textContent).toContain(
      '1 linha tem um problema',
    )
  })

  it('takes a line out of the batch and closes when none is left', async () => {
    const wrapper = await render([water, power])

    document.body
      .querySelector<HTMLButtonElement>('[aria-label="Tirar Conta de água do lote"]')!
      .click()
    await flushPromises()

    expect(wrapper.emitted('remove')).toEqual([['m-1']])
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(document.body.querySelectorAll('[data-slot="batch-line"]')).toHaveLength(1)

    document.body
      .querySelector<HTMLButtonElement>('[aria-label="Tirar Conta de luz do lote"]')!
      .click()
    await flushPromises()

    expect(wrapper.emitted('remove')).toEqual([['m-1'], ['m-2']])
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('starts the lines over each time it opens', async () => {
    const wrapper = await render([water], { open: false })

    await wrapper.setProps({ open: true })
    await flushPromises()
    await type('Valor pago: Conta de água', '9000')
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
    await flushPromises()

    expect(field('Valor pago: Conta de água').value).toBe('100,00')
  })

  it('emits close from the cancel button', async () => {
    const wrapper = await render([water])

    buttonWithText('Cancelar')!.click()
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('keeps the focus on the field when the mouse goes down on Cancelar', async () => {
    await render([water])
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    buttonWithText('Cancelar')!.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('emits close when the dialog asks to close, with Escape', async () => {
    const wrapper = await render([water])

    document.body
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('labels the amount of an income card as received and edits it', async () => {
    useCompactViewport(true)
    await render([salary])

    await type('Valor recebido: Salário', '800000')
    await type('Desconto: Salário', '10000')

    expect(document.body.textContent).toContain('Valor recebido')
    expect(field('Valor recebido: Salário').value).not.toBe('')
  })

  it('compacts itself while the form does not fit the screen', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(600)

    await render([water, power])

    const form = document.body.querySelector('form')!
    expect(form.getAttributeNames()).toEqual(
      expect.arrayContaining(['data-tight', 'data-compact', 'data-short']),
    )
  })

  it('lays the lines out as cards on a small screen', async () => {
    useCompactViewport(true)
    await render([water, power], { refusals: { 'm-1': 'movement-already-paid' } })
    await type('Valor pago: Conta de água', '12000')

    expect(document.body.querySelector('table')).toBeNull()
    expect(document.body.querySelectorAll('[data-slot="batch-line"]')).toHaveLength(2)
    expect(document.body.querySelector('[data-slot="line-issue"]')).not.toBeNull()
    expect(document.body.querySelector('[data-slot="line-refusal"]')!.textContent).toContain(
      'Este movimento já foi pago.',
    )

    await type('Desconto: Conta de luz', '500')
    expect(field('Valor pago: Conta de luz').value).toBe('45,00')

    document.body
      .querySelector<HTMLButtonElement>('[aria-label="Tirar Conta de luz do lote"]')!
      .click()
    await flushPromises()
    expect(document.body.querySelectorAll('[data-slot="batch-line"]')).toHaveLength(1)
  })

  describe('estimated lines', () => {
    const energy: BatchMovement = { ...water, name: 'Conta de energia', estimated: true }

    function movementsTotal() {
      return document.body.querySelector('[data-slot="movements-total"]')?.textContent
    }

    it('badges the estimated line and shows the value of the movements', async () => {
      await render([energy, power])

      const lines = [...document.body.querySelectorAll('[data-slot="batch-line"]')]
      expect(lines.map((line) => line.querySelector('[data-slot="estimated"]') !== null)).toEqual([
        true,
        false,
      ])
      expect(movementsTotal()).toMatch(/Valor dos movimentos\s*R\$\s150,00/)
    })

    it('has no value of the movements without an estimated line', async () => {
      await render([water, power])

      expect(movementsTotal()).toBeUndefined()
    })

    it('takes a value above the estimate and sends it', async () => {
      const wrapper = await render([energy, power])

      await type('Valor pago: Conta de energia', '12000')
      expect(document.body.querySelector('[data-slot="line-issue"]')).toBeNull()
      expect(field('Desconto: Conta de energia').value).toBe('0,00')
      expect(movementsTotal()).toMatch(/R\$\s170,00/)
      expect(summary()).toMatch(/Total pago\s*R\$\s170,00/)
      await submit()

      expect(wrapper.emitted('pay')![0]![0]).toMatchObject({
        movements: [
          { id: 'm-1', discount: 0, value: 120 },
          { id: 'm-2', discount: 0 },
        ],
      })
    })

    it('badges the estimated card on the phone', async () => {
      useCompactViewport(true)

      await render([energy, power])

      expect(document.body.querySelectorAll('[data-slot="estimated"]')).toHaveLength(1)
    })
  })
})
