import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ImportLineResult from '@/components/imports/ImportLineResult.vue'
import { createTestPlugins } from '@/test/mounting'
import type { ImportCandidateView, ImportLineView } from '@/types'

function render(overrides: Partial<ImportLineView>) {
  const { plugins } = createTestPlugins()
  return mount(ImportLineResult, {
    props: {
      periodId: 'p-11',
      target: 'CARD',
      line: { id: 'l-1', value: -10, action: 'LINK', ...overrides } as ImportLineView,
    },
    global: { plugins },
  })
}

function target(periodId: string, name = 'Seguro de vida') {
  return {
    kind: 'MOVEMENT',
    id: 'm-1',
    name,
    financialPeriod: { id: periodId, name: 'Outubro de 2026' },
  } as ImportCandidateView
}

describe('ImportLineResult', () => {
  it('names the period of a linked entry only when it is not the one of the import', () => {
    expect(render({ link: target('p-10') }).text()).toBe(
      'Vinculada a “Seguro de vida” de Outubro, paga no cartão',
    )
    expect(render({ link: target('p-11') }).text()).toBe(
      'Vinculada a “Seguro de vida”, paga no cartão',
    )
  })

  it('tells the installments of the recurring created, or that it has no end', () => {
    expect(render({ action: 'CREATE_RECURRING', installment: 1, installments: 4 }).text()).toBe(
      'Recorrente criado (1/4) e parcela paga no cartão',
    )
    expect(render({ action: 'CREATE_RECURRING' }).text()).toBe(
      'Recorrente sem fim criado e lançamento pago no cartão',
    )
  })

  it('tells the date a line was already imported', () => {
    const wrapper = render({
      action: 'IGNORE',
      ignoreReason: { code: 'already-imported', date: '2026-10-05' },
    })

    expect(wrapper.text()).toBe('Já importada em 05/10/2026')
  })

  it('shows an ignored line in the muted tone with the reason', () => {
    const wrapper = render({ action: 'IGNORE', ignoreReason: { code: 'already-registered' } })

    expect(wrapper.text()).toBe('Já registrada')
    expect(wrapper.find('[data-slot="line-result"]').classes()).toContain('text-muted-foreground')
  })
  it('tells where the money of a compartment line goes, by the stored name when it was deleted', () => {
    expect(
      render({
        action: 'COMPARTMENT',
        value: -300,
        compartment: { id: 'k-1', name: 'Reserva', balance: 1 },
      }).text(),
    ).toBe('Guardado em Reserva')
    expect(render({ action: 'COMPARTMENT', value: 150, compartmentName: 'Viagem' }).text()).toBe(
      'Resgatado de Viagem',
    )
  })

  it('tells when an ignored line was refunded and the day of the pair', () => {
    const wrapper = render({
      action: 'IGNORE',
      ignoreReason: { code: 'refund-pair', date: '2026-11-09' },
    })

    expect(wrapper.text()).toBe('Estornada em 09/11/2026')
  })
})
