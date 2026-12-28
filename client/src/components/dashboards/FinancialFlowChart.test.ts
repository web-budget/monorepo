import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FinancialFlowChart from '@/components/dashboards/FinancialFlowChart.vue'
import { useAppearanceStore } from '@/stores/appearance'
import { createTestPlugins } from '@/test/mounting'
import type { OverviewPeriod } from '@/types'

vi.mock('vue-chartjs', () => ({
  Bar: defineComponent({
    name: 'BarChartStub',
    props: {
      data: { type: Object, default: undefined },
      options: { type: Object, default: undefined },
      plugins: { type: Array, default: undefined },
    },
    setup: () => () => h('canvas'),
  }),
}))

const periods: OverviewPeriod[] = [
  {
    financialPeriod: {
      id: 'p-9',
      name: 'Setembro',
      startingAt: '2026-09-01',
      endingAt: '2026-09-30',
    },
    revenues: 1000,
    expenses: 400,
    result: 600,
    recorded: true,
  },
  {
    financialPeriod: {
      id: 'p-10',
      name: 'Outubro',
      startingAt: '2026-10-01',
      endingAt: '2026-10-31',
    },
    revenues: 800,
    expenses: 300,
    result: 500,
    recorded: false,
  },
]

const tokens: Record<string, string> = {
  '--income': 'rgb(0, 128, 0)',
  '--expense': 'rgb(200, 0, 0)',
  '--border': 'rgb(220, 220, 220)',
  '--muted-foreground': 'rgb(100, 100, 100)',
  '--font-mono': 'IBM Plex Mono',
  '--font-sans': 'IBM Plex Sans',
}

function setTokens(values: Record<string, string>) {
  for (const [token, value] of Object.entries(values)) {
    document.documentElement.style.setProperty(token, value)
  }
}

function render(shown: OverviewPeriod[] = periods) {
  const { plugins } = createTestPlugins({ stubActions: false })
  const wrapper = mount(FinancialFlowChart, { props: { periods: shown }, global: { plugins } })
  const bar = () => wrapper.findComponent({ name: 'BarChartStub' })
  return { wrapper, bar }
}

describe('FinancialFlowChart', () => {
  beforeEach(() => {
    setTokens(tokens)
  })

  afterEach(() => {
    document.documentElement.removeAttribute('style')
  })

  it('draws one column per period, named as registered, with no calendar months', () => {
    const { bar } = render()

    const data = bar().props('data')
    expect(data.labels).toEqual(['Setembro', 'Outubro'])
    expect(data.datasets.map((dataset: { label: string }) => dataset.label)).toEqual([
      'Receitas',
      'Despesas pagas',
    ])
    expect(data.datasets[0].data).toEqual([1000, 800])
    expect(data.datasets[1].data).toEqual([400, 300])
  })

  it('keeps two short periods of the same month apart and a long one in a single column', () => {
    const { bar } = render([
      {
        financialPeriod: {
          id: 'a',
          name: 'Primeira quinzena',
          startingAt: '2026-10-01',
          endingAt: '2026-10-14',
        },
        revenues: 100,
        expenses: 10,
        result: 90,
        recorded: true,
      },
      {
        financialPeriod: {
          id: 'b',
          name: 'Do meio de outubro ao meio de novembro',
          startingAt: '2026-10-15',
          endingAt: '2026-11-14',
        },
        revenues: 200,
        expenses: 20,
        result: 180,
        recorded: true,
      },
    ])

    const data = bar().props('data')
    expect(data.labels).toEqual(['Primeira quinzena', 'Do meio de outubro ao meio de novembro'])
    expect(data.datasets[0].data).toEqual([100, 200])
    const { title } = bar().props('options').plugins.tooltip.callbacks
    expect(title([{ dataIndex: 1 }])).toEqual([
      'Do meio de outubro ao meio de novembro',
      '15/10 – 14/11',
    ])
  })

  it('gives two periods that end in the same month their own names on the axis', () => {
    const { bar } = render([
      {
        financialPeriod: {
          id: 'long',
          name: 'Nov a meio de dez',
          startingAt: '2026-11-15',
          endingAt: '2026-12-14',
        },
        revenues: 100,
        expenses: 10,
        result: 90,
        recorded: true,
      },
      {
        financialPeriod: {
          id: 'day',
          name: 'Dia 15/12',
          startingAt: '2026-12-15',
          endingAt: '2026-12-15',
        },
        revenues: 20,
        expenses: 5,
        result: 15,
        recorded: true,
      },
    ])

    expect(bar().props('data').labels).toEqual(['Nov a meio de dez', 'Dia 15/12'])
  })

  it('cuts the name on the axis with an ellipsis when the column is too narrow for it', () => {
    const { bar } = render([
      {
        financialPeriod: {
          id: 'a',
          name: 'Do meio de outubro ao meio de novembro',
          startingAt: '2026-10-15',
          endingAt: '2026-11-14',
        },
        revenues: 100,
        expenses: 10,
        result: 90,
        recorded: true,
      },
      {
        financialPeriod: {
          id: 'b',
          name: 'Dia 15/11',
          startingAt: '2026-11-15',
          endingAt: '2026-11-15',
        },
        revenues: 20,
        expenses: 5,
        result: 15,
        recorded: true,
      },
    ])

    const { callback } = bar().props('options').scales.x.ticks
    const wide = { width: 680, chart: { width: 720 } }
    const narrow = { width: 160, chart: { width: 200 } }
    const tiny = { width: 10, chart: { width: 200 } }
    expect(callback.call(wide, 0, 0, [])).toBe('Do meio de outubro ao meio de novembro')
    expect(callback.call(narrow, 0, 0, [])).toBe('Do meio de o…')
    expect(callback.call(narrow, 1, 0, [])).toBe('Dia 15/11')
    expect(callback.call(tiny, 0, 1, [])).toBe('Do…')
    expect(callback.call(narrow, 5, 5, [])).toBe('')
  })

  it('shares the axis only among the labels that show when every third period is named', () => {
    const many: OverviewPeriod[] = Array.from({ length: 19 }, (_, index) => ({
      financialPeriod: {
        id: `p-${index}`,
        name: `Periodo longo ${index}`,
        startingAt: '2025-01-01',
        endingAt: '2025-01-28',
      },
      revenues: 10,
      expenses: 5,
      result: 5,
      recorded: true,
    }))
    const { bar } = render(many)

    const { callback } = bar().props('options').scales.x.ticks
    const axis = { width: 700, chart: { width: 720 } }
    expect(callback.call(axis, 0, 0, [])).toBe('Periodo long…')
    expect(callback.call(axis, 1, 1, [])).toBe('')
  })

  it('takes the colors from the tokens, with the provisional period at 45% of the color', () => {
    const { bar } = render()

    const [revenues, expenses] = bar().props('data').datasets
    expect(revenues.backgroundColor[0]).toBe(tokens['--income'])
    expect(revenues.backgroundColor[1]).toBe('color-mix(in oklch, rgb(0, 128, 0) 45%, transparent)')
    expect(expenses.backgroundColor[0]).toBe(tokens['--expense'])
    expect(expenses.backgroundColor[1]).toBe('color-mix(in oklch, rgb(200, 0, 0) 45%, transparent)')
    expect(revenues.hoverBackgroundColor).toEqual(revenues.backgroundColor)
    expect(revenues.borderColor).toBe(tokens['--income'])
    expect(expenses.borderColor).toBe(tokens['--expense'])
  })

  it('draws a round axis in plain numbers, with the interface fonts, scaled to the chart width', () => {
    const { bar } = render()

    const { y, x } = bar().props('options').scales
    expect(y.min).toBe(0)
    expect(y.max).toBe(1000)
    expect(y.ticks.stepSize).toBe(250)
    expect(y.ticks.font.family).toBe('IBM Plex Mono')
    expect(x.ticks.font.family).toBe('IBM Plex Sans')
    const { tooltip } = bar().props('options').plugins
    expect(tooltip.titleFont.family).toBe('IBM Plex Sans')
    expect(tooltip.bodyFont.family).toBe('IBM Plex Sans')
    expect(y.ticks.callback(1500)).toBe('1.500')
    expect(y.grid.color).toBe(tokens['--border'])
    expect(x.ticks.color).toBe(tokens['--muted-foreground'])
    expect(x.ticks.font.size({ chart: { width: 720 } })).toBe(12)
    expect(y.ticks.font.size({ chart: { width: 720 } })).toBe(11)
    expect(x.ticks.font.size({ chart: { width: 200 } })).toBe(10)
    expect(x.ticks.font.size({ chart: { width: 2000 } })).toBe(16)
  })

  it('marks the provisional period for the plugin and names the period and its dates in the tooltip', () => {
    const { bar } = render()

    const { plugins, scales } = bar().props('options')
    expect(plugins.flowMarks).toEqual({
      empty: [],
      provisional: [1],
      color: tokens['--muted-foreground'],
      font: 'IBM Plex Mono',
    })
    expect(plugins.tooltip.callbacks.title([{ dataIndex: 1 }])).toEqual([
      'Outubro',
      '01/10 – 31/10',
    ])
    expect(plugins.tooltip.callbacks.label({ dataset: { label: 'Receitas' }, raw: 800 })).toMatch(
      /^Receitas: R\$\s*800,00$/,
    )
    expect(plugins.legend.display).toBe(false)
    expect(scales.x.ticks.autoSkip).toBe(true)
  })

  it('marks a period without movement as empty but keeps the axis while another one has movement', () => {
    const { bar } = render([
      ...periods,
      {
        financialPeriod: {
          id: 'p-11',
          name: 'Novembro',
          startingAt: '2026-11-01',
          endingAt: '2026-11-30',
        },
        revenues: 0,
        expenses: 0,
        result: 0,
        recorded: false,
      },
    ])

    const { plugins, scales } = bar().props('options')
    expect(plugins.flowMarks.empty).toEqual([2])
    expect(plugins.flowMarks.provisional).toEqual([1])
    expect(scales.y.display).toBe(true)
  })

  it('hides the numeric axis when no period has paid movement', () => {
    const { bar } = render([
      {
        financialPeriod: {
          id: 'p-11',
          name: 'Novembro',
          startingAt: '2026-11-01',
          endingAt: '2026-11-30',
        },
        revenues: 0,
        expenses: 0,
        result: 0,
        recorded: false,
      },
    ])

    const { plugins, scales } = bar().props('options')
    expect(scales.y.display).toBe(false)
    expect(scales.y.max).toBe(1)
    expect(plugins.flowMarks.empty).toEqual([0])
  })

  it('names only every third period past eighteen and stops skipping labels by itself', () => {
    const many: OverviewPeriod[] = Array.from({ length: 19 }, (_, index) => ({
      financialPeriod: {
        id: `p-${index}`,
        name: `P${index}`,
        startingAt: '2025-01-01',
        endingAt: `${2025 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-28`,
      },
      revenues: 10,
      expenses: 5,
      result: 5,
      recorded: true,
    }))
    const { plugins } = createTestPlugins({ stubActions: false })
    const wrapper = mount(FinancialFlowChart, {
      props: { periods: many },
      global: { plugins },
    })

    const bar = wrapper.findComponent({ name: 'BarChartStub' })
    expect(bar.props('data').labels.slice(0, 4)).toEqual(['P0', '', '', 'P3'])
    expect(bar.props('options').scales.x.ticks.autoSkip).toBe(false)
  })

  it('gives the chart the same height as the result by year chart on wide screens', () => {
    const { wrapper } = render()

    expect(wrapper.find('[role="img"]').classes()).toContain('lg:h-64')
  })

  it('registers the plugin that draws the empty months', () => {
    const { bar } = render()

    expect(bar().props('plugins')).toEqual([expect.objectContaining({ id: 'flowMarks' })])
  })

  it('explains the three kinds of bar in its own legend', () => {
    const { wrapper } = render()

    expect(wrapper.find('[data-slot="chart-legend"]').text()).toBe(
      'ReceitasDespesas pagas Provisório (período aberto)',
    )
    expect(wrapper.find('[role="img"]').attributes('aria-label')).toBe(
      'Receitas e despesas por período',
    )
  })

  it('reads the colors again when the theme changes', async () => {
    const { bar } = render()
    setTokens({ '--income': 'rgb(1, 2, 3)' })

    useAppearanceStore().setMode('dark')
    await flushPromises()

    expect(bar().props('data').datasets[0].borderColor).toBe('rgb(1, 2, 3)')
  })
})
