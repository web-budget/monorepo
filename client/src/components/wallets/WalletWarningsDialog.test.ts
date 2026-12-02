import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import WalletWarningsDialog from '@/components/wallets/WalletWarningsDialog.vue'
import { createTestPlugins } from '@/test/mounting'
import type { WalletBalanceView } from '@/types'

const wallet: WalletBalanceView = {
  id: 'w-1',
  name: 'Conta digital',
  type: 'BANK_ACCOUNT',
  active: true,
  currentBalance: 320,
  compartmentsBalance: 2000,
  totalBalance: 2320,
  compartmentCount: 1,
  upcomingInvoices: {
    total: 860,
    shortfall: 540,
    until: '2026-12-11',
    items: [
      {
        id: 'i-1',
        card: { id: 'c-1', name: 'Cartão Verde', lastFourDigits: '4821' },
        dueDate: '2026-12-07',
        value: 860,
        status: 'CLOSED',
      },
    ],
  },
}

async function render(target: WalletBalanceView | null = wallet) {
  const { plugins } = createTestPlugins()
  const wrapper = mount(WalletWarningsDialog, {
    props: { wallet: target },
    attachTo: document.body,
    global: { plugins },
  })
  await flushPromises()
  return wrapper
}

function bodyButton(label: string) {
  const button = [...document.body.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!button) {
    throw new Error(`no button "${label}"`)
  }
  return button
}

describe('WalletWarningsDialog', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('names the wallet, the free balance and each invoice the balance does not cover', async () => {
    await render()

    const body = document.body.textContent ?? ''
    expect(body).toContain('Avisos de Conta digital')
    expect(body).toContain('Saldo livre 320,00')
    expect(body).toContain('O saldo livre não cobre a fatura de 07/12')
    expect(body).toContain('860,00')
    expect(body).toContain('Cartão Verde · vence 07/12/2026 · faltam 540,00')
    expect(document.body.querySelectorAll('[data-slot="wallet-warning"]')).toHaveLength(1)
  })

  it('writes a negative free balance with the minus sign', async () => {
    await render({ ...wallet, currentBalance: -12.4 })

    expect(document.body.textContent).toContain('Saldo livre −12,40')
  })

  it('lists one line per uncovered invoice', async () => {
    const [first] = wallet.upcomingInvoices!.items
    await render({
      ...wallet,
      currentBalance: 0,
      upcomingInvoices: {
        ...wallet.upcomingInvoices!,
        items: [first!, { ...first!, id: 'i-2', dueDate: '2026-12-09', value: 100 }],
      },
    })

    expect(document.body.querySelectorAll('[data-slot="wallet-warning"]')).toHaveLength(2)
  })

  it('offers to withdraw, transfer and view the wallet', async () => {
    const wrapper = await render()

    bodyButton('Resgatar').click()
    bodyButton('Transferir').click()
    bodyButton('Ver saldo da carteira').click()

    expect(wrapper.emitted('withdraw')).toHaveLength(1)
    expect(wrapper.emitted('transfer')).toHaveLength(1)
    expect(wrapper.emitted('view')).toHaveLength(1)
  })

  it.each([
    ['without piggy banks', { compartmentCount: 0 }],
    ['when the wallet is inactive', { active: false }],
  ])('does not offer to withdraw %s', async (_, overrides) => {
    await render({ ...wallet, ...overrides })

    expect(bodyButton('Resgatar').hasAttribute('disabled')).toBe(true)
  })

  it('asks to close when the dialog is dismissed', async () => {
    const wrapper = await render()

    document.body
      .querySelector('[data-slot="dialog-close"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('keeps showing the last wallet while it closes', async () => {
    const wrapper = await render()

    await wrapper.setProps({ wallet: null })

    expect(document.body.textContent).toContain('Avisos de Conta digital')
  })
})
