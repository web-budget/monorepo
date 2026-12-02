import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImportLineDetail from '@/components/imports/ImportLineDetail.vue'
import { createTestPlugins } from '@/test/mounting'
import type { ImportCandidateView, ImportLineView } from '@/types'

function render(overrides: Partial<ImportLineView>) {
  const { plugins } = createTestPlugins()
  return mount(ImportLineDetail, {
    props: {
      periodId: 'p-11',
      line: { id: 'l-1', action: 'LINK', pending: [], ...overrides } as ImportLineView,
    },
    global: { plugins },
  })
}

function target(overrides: Partial<ImportCandidateView> = {}) {
  return { kind: 'MOVEMENT', id: 'm-1', name: 'Seguro de vida', value: 60, ...overrides } as never
}

describe('ImportLineDetail', () => {
  it('shows the linked entry without the period when it is the one of the import', () => {
    const wrapper = render({
      link: target({ financialPeriod: { id: 'p-11', name: 'Novembro de 2026' } as never }),
    })

    expect(wrapper.text()).toBe('Seguro de vida')
  })

  it('shows the linked entry with the month when it belongs to another period', () => {
    const wrapper = render({
      link: target({ financialPeriod: { id: 'p-10', name: 'Outubro de 2026' } as never }),
    })

    expect(wrapper.text()).toBe('Seguro de vida· Outubro')
  })

  it('shows the linked entry alone when it has no period', () => {
    expect(render({ link: target() }).text()).toBe('Seguro de vida')
  })

  it('shows the installments of a recurring to create or tells it has no end', () => {
    const base = {
      action: 'CREATE_RECURRING' as const,
      costCenter: { name: 'Casa' } as never,
      classification: { name: 'Contas' } as never,
    }

    expect(render({ ...base, installment: 2, installments: 6 }).text()).toMatch(
      /^2\/6\s*· Casa · Contas$/,
    )
    expect(render(base).text()).toMatch(/^sem fim\s*· Casa · Contas$/)
  })

  it('joins the reasons that are missing', () => {
    const wrapper = render({
      action: 'CREATE',
      pending: ['cost-center', 'classification', 'installments'],
    })

    expect(wrapper.find('[data-slot="line-missing"]').text()).toBe(
      'Falta centro de custo e classificação e parcelas',
    )
  })
  it('tells where a compartment line puts or takes the money from, and what is missing', () => {
    const reserve = { id: 'k-1', name: 'Reserva', balance: 1 }

    expect(render({ action: 'COMPARTMENT', value: -300, compartment: reserve }).text()).toBe(
      'Guardar em Reserva',
    )
    expect(render({ action: 'COMPARTMENT', value: 300, compartment: reserve }).text()).toBe(
      'Resgatar de Reserva',
    )
    expect(render({ action: 'COMPARTMENT', pending: ['compartment'] }).text()).toBe(
      'Falta cofrinho',
    )
  })

  it('tells when an ignored line was refunded and the day of the pair', () => {
    const wrapper = render({
      action: 'IGNORE',
      ignoreReason: { code: 'refund-pair', date: '2026-11-09' },
    })

    expect(wrapper.text()).toBe('Estornada em 09/11/2026')
  })

  it('shows the text of the file under the detail when the name came from the memory', () => {
    const wrapper = render({
      action: 'CREATE',
      costCenter: { name: 'Casa' } as never,
      classification: { name: 'Mercado' } as never,
      fromMemory: true,
      name: 'Lanche',
      description: 'IFOOD *8F3K2',
    })

    expect(wrapper.find('[data-slot="line-file-text"]').text()).toBe('No arquivo: IFOOD *8F3K2')
    expect(wrapper.text()).toContain('Casa · Mercado')
  })

  it('hides the text of the file when the name is the one of the file or did not come from the memory', () => {
    const base = { action: 'IGNORE' as const, name: 'IFOOD', description: 'IFOOD' }

    expect(
      render({ ...base, fromMemory: true })
        .find('[data-slot="line-file-text"]')
        .exists(),
    ).toBe(false)
    expect(
      render({ ...base, name: 'Lanche', fromMemory: false })
        .find('[data-slot="line-file-text"]')
        .exists(),
    ).toBe(false)
  })
})
