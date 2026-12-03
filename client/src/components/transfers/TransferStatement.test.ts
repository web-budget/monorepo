import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TransferStatement from '@/components/transfers/TransferStatement.vue'
import { createTestPlugins } from '@/test/mounting'

function render(props: Omit<InstanceType<typeof TransferStatement>['$props'], 'title'>) {
  const { plugins } = createTestPlugins()
  return mount(TransferStatement, {
    props: { title: 'Extrato da transferência', ...props },
    global: { plugins },
  })
}

describe('TransferStatement', () => {
  it('shows the title with today and a block per wallet', () => {
    const wrapper = render({
      from: { name: 'Conta corrente', balance: 1000 },
      to: { name: 'Poupança', balance: 50 },
      value: 500,
    })

    expect(wrapper.text()).toContain('Extrato da transferência')
    expect(wrapper.text()).toMatch(/\d{2}\/\d{2}\/\d{4}/)
    expect(wrapper.find('[data-slot="transfer-statement"]').attributes('aria-label')).toBe(
      'Extrato da transferência',
    )
    expect(wrapper.find('[data-slot="transfer-statement"]').attributes('role')).toBe(
      'complementary',
    )
    expect(wrapper.find('[data-side="from"] p').text()).toBe('Conta corrente')
    expect(wrapper.find('[data-side="to"] p').text()).toBe('Poupança')
  })

  it('has no header and no label without a title', () => {
    const wrapper = mount(TransferStatement, {
      props: {
        from: { name: 'Conta corrente', balance: 1000 },
        to: { name: 'Poupança', balance: 50 },
        value: 500,
      },
      global: { plugins: createTestPlugins().plugins },
    })

    const statement = wrapper.find('[data-slot="transfer-statement"]')
    expect(statement.attributes('aria-label')).toBeUndefined()
    expect(statement.find(':scope > p').exists()).toBe(false)
    expect(wrapper.text()).not.toMatch(/\d{2}\/\d{2}\/\d{4}/)
    expect(wrapper.findAll('[data-slot="statement-group"]')).toHaveLength(2)
  })

  it('shows the debit and the credit with the balances before and after', () => {
    const wrapper = render({
      from: { name: 'Conta corrente', balance: 1000 },
      to: { name: 'Poupança', balance: 50 },
      value: 500,
    })

    const from = wrapper.find('[data-side="from"]').text()
    const to = wrapper.find('[data-side="to"]').text()
    expect(from).toMatch(/Saldo anterior\s*R\$\s1\.000,00/)
    expect(from).toMatch(/Débito\s*R\$\s500,00/)
    expect(from).toMatch(/Saldo posterior\s*R\$\s500,00/)
    expect(to).toMatch(/Crédito\s*R\$\s500,00/)
    expect(to).toMatch(/Saldo posterior\s*R\$\s550,00/)
    expect(from + to).not.toMatch(/[+−]/)
    expect(wrapper.find('[data-side="from"] .text-expense').exists()).toBe(true)
    expect(wrapper.find('[data-side="to"] .text-income').exists()).toBe(true)
  })

  it('signs only the balances that are negative', () => {
    const wrapper = render({
      from: { name: 'Conta corrente', balance: 100 },
      to: { name: 'Poupança', balance: -50 },
      value: 300,
    })

    const from = wrapper.find('[data-side="from"]').text()
    const to = wrapper.find('[data-side="to"]').text()
    expect(from).toMatch(/Saldo anterior\s*R\$\s100,00/)
    expect(from).toMatch(/Saldo posterior\s*−R\$\s200,00/)
    expect(to).toMatch(/Saldo anterior\s*−R\$\s50,00/)
    expect(to).toMatch(/Saldo posterior\s*R\$\s250,00/)
  })

  it('leaves the balances out while they are unknown or the wallet is not chosen', () => {
    const wrapper = render({
      from: { name: 'Conta corrente', balance: null },
      to: null,
      value: 0,
    })

    expect(wrapper.find('[data-side="from"]').text()).not.toMatch(/Saldo anterior\s*R\$/)
    expect(wrapper.find('[data-side="to"]').text()).toContain('---')
    expect(wrapper.find('[data-side="from"]').text()).toMatch(/Débito\s*R\$\s0,00/)
  })
})
