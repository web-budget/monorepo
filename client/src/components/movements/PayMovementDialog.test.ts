import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invoicesApi } from '@/api/invoices'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import { Select } from '@/components/ui/select'
import { installZodErrorMap } from '@/schemas/zodErrorMap'
import { pageOf, problem, settle } from '@/test/crud'
import { createTestPlugins } from '@/test/mounting'

vi.mock('@/api/invoices')

interface Payable {
  id: string
  name: string
  type: 'INCOME' | 'EXPENSE'
  value: number
  estimated?: boolean
  invoicePayment?: boolean
  suggestedCard?: string | null
  financialPeriod?: { id: string; name: string }
}

const expense: Payable = {
  id: 'm-1',
  name: 'Conta de água',
  type: 'EXPENSE',
  value: 100,
  financialPeriod: { id: 'p-11', name: 'Novembro de 2026' },
}
const income: Payable = { id: 'm-2', name: 'Salário', type: 'INCOME', value: 8400 }
const wallets = [
  { id: 'w-1', name: 'Conta corrente', bank: 'Banco Alfa' },
  { id: 'w-2', name: 'Poupança' },
] as never[]
const cards = [{ id: 'k-1', name: 'Visa Platinum' }] as never[]
const twoCards = [
  { id: 'k-1', name: 'Visa Platinum' },
  { id: 'k-2', name: 'Master Gold' },
] as never[]

function balanceOfMock() {
  return vi.fn<(walletId: string) => Promise<number>>()
}

async function render(
  movement: Payable | null,
  balanceOf = balanceOfMock(),
  options: { wallets?: never[]; cards?: never[]; messages?: string[] } = {},
) {
  installZodErrorMap()
  const { plugins } = createTestPlugins()
  const wrapper = mount(PayMovementDialog, {
    props: {
      movement,
      wallets: options.wallets ?? wallets,
      cards: options.cards ?? cards,
      loading: false,
      messages: options.messages ?? [],
      balanceOf,
    },
    attachTo: document.body,
    global: { plugins },
  })
  await flushPromises()
  return { wrapper, balanceOf }
}

function lastSelect(wrapper: Awaited<ReturnType<typeof render>>['wrapper']) {
  const selects = wrapper.findAllComponents(Select)
  return selects[selects.length - 1]!
}

function input(name: string) {
  return document.body.querySelector<HTMLInputElement>(`[name="${name}"]`)!
}

function buttonWithText(text: string) {
  return [...document.body.querySelectorAll('button')].find(
    (button) => button.textContent?.trim() === text,
  )
}

async function type(name: string, value: string) {
  const element = input(name)
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}

async function typeByKey(name: string, digits: string) {
  for (let length = 1; length <= digits.length; length++) {
    await type(name, digits.slice(0, length))
  }
}

async function submit() {
  document.body.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await settle()
}

async function payByCard() {
  buttonWithText('Cartão de crédito')!.click()
  await flushPromises()
}

async function payByWallet() {
  buttonWithText('Carteira')!.click()
  await flushPromises()
}

function summary() {
  return document.body.querySelector('[data-slot="payment-summary"]')!.textContent!
}

describe('PayMovementDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.replaceChildren()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 21))
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([{ id: 'i-1' }] as never[]))
  })

  it('shows the payment errors from the server in the dialog', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(100), {
      messages: ['A data do pagamento não pode ser futura'],
    })

    const alert = document.body.querySelector('[role="dialog"] [data-slot="server-error"]')
    expect(alert!.textContent).toContain('A data do pagamento não pode ser futura')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays closed without a movement', async () => {
    await render(null)

    expect(document.body.querySelector('form')).toBeNull()
  })

  it('titles the dialog as a payment for an expense', async () => {
    await render(expense)

    expect(document.body.textContent).toContain('Pagar “Conta de água”')
  })

  it('titles the dialog as a receipt for an income', async () => {
    await render(income)

    expect(document.body.textContent).toContain('Receber “Salário”')
  })

  it('gives the payment method the whole width of the dialog, in equal halves', async () => {
    await render(expense)

    const group = buttonWithText('Carteira')!.parentElement!
    expect(group.parentElement!.className).toContain('[&>div]:w-full')
    expect(group.parentElement!.className).toContain('[&>div>button]:flex-1')
    expect(document.body.querySelector('[role="dialog"]')!.className).toContain('sm:max-w-lg')
  })

  it('opens on today with the first wallet chosen and a confirm button with a check icon', async () => {
    await render(expense)

    expect(input('paidOn').value).toBe('21/11/2026')
    expect(document.body.textContent).toContain('Conta corrente, Banco Alfa')
    expect(buttonWithText('Confirmar')!.querySelector('svg')).not.toBeNull()
  })

  it('sums up the payment, with the balance of the chosen wallet', async () => {
    const { wrapper, balanceOf } = await render(expense, balanceOfMock().mockResolvedValue(1000))

    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()
    await type('discount', '1500')

    expect(balanceOf).toHaveBeenCalledWith('w-2')
    expect(summary()).toMatch(/Saldo da carteira\s*R\$\s1\.000,00/)
    expect(summary()).toMatch(/Valor pago\s*R\$\s85,00/)
    expect(summary()).toMatch(/Saldo depois\s*R\$\s915,00/)
  })

  it('reads the balance of the default wallet again when the dialog opens for another movement', async () => {
    const balanceOf = balanceOfMock()
    balanceOf.mockResolvedValueOnce(1000).mockResolvedValueOnce(900)
    const { wrapper } = await render(null, balanceOf)

    await wrapper.setProps({ movement: expense })
    await flushPromises()
    await wrapper.setProps({ movement: null })
    await flushPromises()
    await wrapper.setProps({ movement: { ...expense, id: 'm-9' } })
    await flushPromises()

    expect(balanceOf.mock.calls.map(([walletId]) => walletId)).toEqual(['w-1', 'w-1'])
    expect(summary()).toMatch(/Saldo da carteira\s*R\$\s900,00/)
  })

  it('keeps the movement on screen while it closes', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(1000))
    const shown = summary()

    await wrapper.setProps({ movement: null })

    expect(document.body.textContent).toContain('Pagar “Conta de água”')
    expect(summary()).toBe(shown)
  })

  it('pays nothing while it closes', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(1000))

    await wrapper.setProps({ movement: null })
    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
  })

  it('starts over when the same movement opens again', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(1000))
    await type('discount', '500')

    await wrapper.setProps({ movement: null })
    await flushPromises()
    await wrapper.setProps({ movement: expense })
    await flushPromises()

    expect(input('discount').value).toBe('0,00')
    expect(input('amountToPay').value).toBe('100,00')
  })

  it('does not carry the missing invoice alert over to the next movement', async () => {
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))
    const { wrapper } = await render({ ...expense, suggestedCard: 'k-1' })
    expect(document.body.querySelector('[data-slot="no-open-invoice"]')).not.toBeNull()

    await wrapper.setProps({ movement: null })
    await flushPromises()
    vi.mocked(invoicesApi.findAll).mockReturnValue(new Promise(() => undefined))
    await wrapper.setProps({ movement: { ...expense, id: 'm-9', suggestedCard: 'k-1' } })
    await flushPromises()

    expect(document.body.querySelector('[data-slot="no-open-invoice"]')).toBeNull()
  })

  it('counts a cleared discount as zero', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(1000))
    await type('discount', '500')

    await type('discount', '')

    expect(summary()).toMatch(/Valor pago\s*R\$\s100,00/)
  })

  it('adds an income to the balance', async () => {
    const { wrapper } = await render(income, balanceOfMock().mockResolvedValue(1000))

    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    expect(summary()).toMatch(/Valor recebido\s*R\$\s8\.400,00/)
    expect(summary()).toMatch(/Saldo depois\s*R\$\s9\.400,00/)
  })

  it('hides the balance until it is read and when it cannot be read', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockRejectedValue(problem(500)))

    expect(summary()).not.toContain('Saldo da carteira')
    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    expect(summary()).not.toContain('Saldo depois')
    expect(document.body.querySelector('[data-slot="server-error"]')).not.toBeNull()
  })

  it('forgets the balance when the wallet is cleared', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(1000))
    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()
    expect(summary()).toContain('Saldo da carteira')

    lastSelect(wrapper).vm.$emit('update:modelValue', '')
    await flushPromises()

    expect(summary()).not.toContain('Saldo da carteira')
  })

  it('opens with no wallet and no card when there are none', async () => {
    const { wrapper } = await render(expense, balanceOfMock(), { wallets: [], cards: [] })

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('asks for the wallet before paying', async () => {
    const { wrapper } = await render(expense)
    lastSelect(wrapper).vm.$emit('update:modelValue', '')
    await flushPromises()

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('refuses a discount as big as the value', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('discount', '10000')

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('O desconto precisa ser menor que o valor.')
  })

  it('emits the payment with the date, the preselected wallet and the discount', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('discount', '500')

    await submit()

    expect(wrapper.emitted('pay')).toEqual([
      [expense, { wallet: 'w-1', paidOn: '2026-11-21', discount: 5 }],
    ])
  })

  it('does not pay with a payment date that is not a date, and says so', async () => {
    // Vue drops events fired at the frozen fake Date, and this test needs the blur to reach the field
    vi.useRealTimers()
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('paidOn', '31022026')
    input('paidOn').focus()
    input('paidOn').blur()
    await flushPromises()

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Data inválida.')
    expect(input('paidOn').value).toBe('31022026')
  })

  it('opens with the amount to pay equal to the movement value and no discount', async () => {
    await render(expense)

    expect(document.body.textContent).toContain('Valor a pagar')
    expect(input('amountToPay').value).toBe('100,00')
    expect(input('discount').value).toBe('0,00')
  })

  it('labels the field as amount to receive on an income', async () => {
    await render(income)

    expect(document.body.textContent).toContain('Valor a receber')
    expect(input('amountToPay').value).toBe('8.400,00')
  })

  it('fills the discount and the summary from the amount to pay', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(0))

    await type('amountToPay', '9250')

    expect(input('discount').value).toBe('7,50')
    expect(summary()).toMatch(/Desconto\s*R\$\s7,50/)
    expect(summary()).toMatch(/Valor pago\s*R\$\s92,50/)
  })

  it('fills the amount to pay from the discount', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(0))

    await type('discount', '1000')

    expect(input('amountToPay').value).toBe('90,00')
  })

  it('treats a cleared discount as no discount for the amount to pay', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('discount', '1000')

    await type('discount', '')

    expect(input('amountToPay').value).toBe('100,00')
  })

  it('drops the discount when the amount to pay is cleared', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('amountToPay', '9250')

    await type('amountToPay', '')

    expect(input('amountToPay').value).toBe('')
    expect(input('discount').value).toBe('0,00')
    expect(summary()).toMatch(/Valor pago\s*R\$\s100,00/)
  })

  it('asks for the amount to pay before paying', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('amountToPay', '')

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('refuses an amount to pay above the movement value, typed digit by digit', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))

    await typeByKey('amountToPay', '12000')
    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain(
      'Valor maior que o do movimento. Para pagar mais, edite o movimento.',
    )
    expect(input('discount').value).toBe('0,00')
  })

  it('asks to edit the movement to receive more on an income', async () => {
    const { wrapper } = await render(income, balanceOfMock().mockResolvedValue(0))

    await type('amountToPay', '900000')
    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain(
      'Valor maior que o do movimento. Para receber mais, edite o movimento.',
    )
  })

  it('clears the error of the amount to pay when the discount fixes it', async () => {
    await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('amountToPay', '12000')
    await submit()

    await type('discount', '1000')
    await settle()

    expect(input('amountToPay').value).toBe('90,00')
    expect(document.body.textContent).not.toContain('Valor maior que o do movimento')
  })

  it('does not fill the amount to pay from a discount above the movement value', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))

    await typeByKey('discount', '15000')
    await submit()

    expect(input('amountToPay').value).toBe('0,00')
    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('O desconto precisa ser menor que o valor.')
  })

  it('sends only the discount computed from the amount to pay', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('amountToPay', '9250')

    await submit()

    expect(wrapper.emitted('pay')).toEqual([
      [expense, { wallet: 'w-1', paidOn: '2026-11-21', discount: 7.5 }],
    ])
  })

  it('converts the amount to pay on the card payment too', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await payByCard()
    await type('amountToPay', '9000')

    await submit()

    expect(wrapper.emitted('pay')).toEqual([
      [expense, { card: 'k-1', paidOn: '2026-11-21', discount: 10 }],
    ])
  })

  it('brings the default wallet back after going to the card and returning', async () => {
    const { wrapper } = await render(expense)
    lastSelect(wrapper).vm.$emit('update:modelValue', 'w-2')
    await flushPromises()

    await payByCard()
    await payByWallet()

    expect(lastSelect(wrapper).props('modelValue')).toBe('w-1')
  })

  it('brings the default card back after going to the wallet and returning', async () => {
    const { wrapper } = await render(expense, balanceOfMock(), { cards: twoCards })
    await payByCard()
    lastSelect(wrapper).vm.$emit('update:modelValue', 'k-2')
    await flushPromises()

    await payByWallet()
    await payByCard()

    expect(lastSelect(wrapper).props('modelValue')).toBe('k-1')
  })

  it('offers the method for an expense', async () => {
    const { wrapper } = await render(expense)

    expect(document.body.querySelector('[role="group"]')).not.toBeNull()
    expect(wrapper.findAllComponents(Select)).toHaveLength(1)
  })

  it('does not offer the method for an income', async () => {
    await render(income)

    expect(document.body.querySelector('[role="group"]')).toBeNull()
  })

  it('does not offer the method for an invoice payment', async () => {
    await render({ ...expense, invoicePayment: true })

    expect(document.body.querySelector('[role="group"]')).toBeNull()
  })

  it('pays on the card, showing the invoice instead of the balance and the wallet', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(1000))

    await payByCard()
    await type('discount', '500')

    expect(wrapper.findAllComponents(Select)).toHaveLength(1)
    expect(document.body.textContent).not.toContain('Poupança')
    expect(document.body.querySelector('[data-slot="invoice-line"]')!.textContent).toContain(
      'Visa Platinum, Novembro',
    )
    expect(summary()).not.toContain('Saldo')
    expect(invoicesApi.findAll).toHaveBeenCalledWith({
      card: 'k-1',
      financialPeriod: 'p-11',
      statuses: ['OPEN'],
      size: 1,
    })
    expect(document.body.querySelector('[data-slot="no-open-invoice"]')).toBeNull()

    await submit()

    expect(wrapper.emitted('pay')).toEqual([
      [expense, { card: 'k-1', paidOn: '2026-11-21', discount: 5 }],
    ])
  })

  it('names the invoice without a period or card when they are unknown', async () => {
    await render({ id: 'm-3', name: 'Sem período', type: 'EXPENSE', value: 10 }, balanceOfMock(), {
      cards: [],
    })

    await payByCard()

    expect(document.body.querySelector('[data-slot="invoice-line"]')!.textContent).toContain(',')
    expect(invoicesApi.findAll).not.toHaveBeenCalled()
  })

  it('warns that there is no open invoice and blocks the payment', async () => {
    vi.mocked(invoicesApi.findAll).mockResolvedValue(pageOf([]))
    await render(expense)

    await payByCard()

    const alert = document.body.querySelector('[data-slot="no-open-invoice"]')!
    expect(alert.textContent).toContain('Não há fatura aberta de Visa Platinum em Novembro de 2026')
    expect(alert.textContent).toContain('Nada é lançado.')
    expect(buttonWithText('Confirmar')!.disabled).toBe(true)
  })

  it('goes on when the open invoice cannot be checked', async () => {
    vi.mocked(invoicesApi.findAll).mockRejectedValue(problem(500))
    await render(expense)

    await payByCard()

    expect(document.body.querySelector('[data-slot="no-open-invoice"]')).toBeNull()
    expect(buttonWithText('Confirmar')!.disabled).toBe(false)
  })

  it('asks for the card before paying on it', async () => {
    const { wrapper } = await render(expense)
    await payByCard()
    lastSelect(wrapper).vm.$emit('update:modelValue', '')
    await flushPromises()

    await submit()

    expect(wrapper.emitted('pay')).toBeUndefined()
    expect(document.body.textContent).toContain('Campo obrigatório')
  })

  it('disables the confirm button while loading', async () => {
    const { wrapper } = await render(expense)

    await wrapper.setProps({ loading: true })

    expect(buttonWithText('Confirmar')!.disabled).toBe(true)
  })

  it('emits close when the dialog is dismissed', async () => {
    const { wrapper } = await render(expense)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('does not take the focus from the field when the cancel button is pressed', async () => {
    await render(expense)
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })

    buttonWithText('Cancelar')!.dispatchEvent(press)

    expect(press.defaultPrevented).toBe(true)
  })

  it('emits close from the cancel button', async () => {
    const { wrapper } = await render(expense)

    buttonWithText('Cancelar')!.click()
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('closes when the movement is cleared', async () => {
    const { wrapper } = await render(expense)

    await wrapper.setProps({ movement: null })
    await flushPromises()

    expect(document.body.querySelector('form')).toBeNull()
  })

  it('starts over when another movement opens it', async () => {
    const { wrapper } = await render(expense, balanceOfMock().mockResolvedValue(0))
    await type('discount', '500')

    await wrapper.setProps({ movement: income })
    await flushPromises()

    expect(document.body.textContent).toContain('Receber “Salário”')
    expect(input('discount').value).toBe('0,00')
    expect(input('amountToPay').value).toBe('8.400,00')
  })

  describe('estimated movement', () => {
    const estimate: Payable = { ...expense, estimated: true }

    function row(slot: string) {
      return document.body.querySelector(`[data-slot="${slot}"]`)!.textContent!
    }

    it('keeps the amount and the discount independent and totals them', async () => {
      const { wrapper } = await render(null, balanceOfMock().mockResolvedValue(1000))
      await wrapper.setProps({ movement: estimate })
      await flushPromises()

      await type('amountToPay', '9500')
      expect(input('discount').value).toBe('0,00')
      await type('discount', '500')

      expect(input('amountToPay').value).toBe('95,00')
      expect(row('expected-value')).toMatch(/Valor estimado\s*R\$\s100,00/)
      expect(row('movement-value')).toMatch(/Valor do movimento\s*R\$\s100,00/)
      expect(summary()).toMatch(/Valor pago\s*R\$\s95,00/)
      expect(summary()).toMatch(/Saldo depois\s*R\$\s905,00/)
    })

    it('pays above the estimate, sending the whole value', async () => {
      const { wrapper } = await render(estimate)

      await type('amountToPay', '12000')
      await submit()

      expect(wrapper.emitted('pay')![0]![1]).toEqual({
        wallet: 'w-1',
        paidOn: '2026-11-21',
        discount: 0,
        value: 120,
      })
    })

    it('accepts a discount above the estimate', async () => {
      const { wrapper } = await render(estimate)

      await type('discount', '15000')
      await submit()

      expect(wrapper.emitted('pay')![0]![1]).toMatchObject({ discount: 150, value: 250 })
    })

    it.each(['', '0'])('requires the amount when it is "%s"', async (digits) => {
      const { wrapper } = await render(estimate)

      await type('amountToPay', digits)
      await submit()

      expect(document.body.textContent).toContain('Campo obrigatório')
      expect(summary()).toMatch(/Valor pago\s*R\$\s0,00/)
      expect(wrapper.emitted('pay')).toBeUndefined()
    })

    it('shows no estimate and sends no value for the other movements', async () => {
      const { wrapper } = await render(expense)

      await submit()

      expect(document.body.querySelector('[data-slot="expected-value"]')).toBeNull()
      expect(wrapper.emitted('pay')![0]![1]).not.toHaveProperty('value')
    })
  })
})

describe('PayMovementDialog with a suggested card', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('opens on the card the recurring movement suggests and pays on it', async () => {
    const { wrapper } = await render({ ...expense, suggestedCard: 'k-1' })

    await flushPromises()
    expect(document.body.querySelector('[data-slot="invoice-line"]')).not.toBeNull()
    await submit()

    expect(wrapper.emitted('pay')![0]![1]).toMatchObject({ card: 'k-1' })
  })

  it('keeps the suggested card as the default after going to the wallet and returning', async () => {
    const { wrapper } = await render({ ...expense, suggestedCard: 'k-2' }, balanceOfMock(), {
      cards: twoCards,
    })
    lastSelect(wrapper).vm.$emit('update:modelValue', 'k-1')
    await flushPromises()

    await payByWallet()
    expect(lastSelect(wrapper).props('modelValue')).toBe('w-1')
    await payByCard()

    expect(lastSelect(wrapper).props('modelValue')).toBe('k-2')
  })

  it('opens on the wallet when nothing is suggested', async () => {
    await render({ ...expense, suggestedCard: null })

    expect(document.body.querySelector('[data-slot="invoice-line"]')).toBeNull()
  })
})
