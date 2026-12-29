import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import ImportUndoDialog from '@/components/imports/ImportUndoDialog.vue'
import { Dialog } from '@/components/ui/dialog'
import { createTestPlugins } from '@/test/mounting'
import type { ImportView } from '@/types'

const item = {
  id: 'i-1',
  fileName: 'fatura.ofx',
  target: 'CARD',
  result: {
    created: 1,
    linked: 0,
    linkedTransfers: 0,
    recurring: 0,
    transfers: 0,
    compartments: 0,
    ignored: 0,
  },
} as ImportView

const walletItem = {
  ...item,
  target: 'WALLET',
  result: {
    created: 1,
    linked: 0,
    linkedTransfers: 0,
    recurring: 0,
    transfers: 0,
    compartments: 2,
    ignored: 0,
  },
} as ImportView

function render(target = item) {
  const { plugins } = createTestPlugins()
  return mount(ImportUndoDialog, {
    props: { open: true, item: target, messages: [], loading: false },
    attachTo: document.body,
    global: { plugins },
  })
}

function dialogButton(text: string) {
  return Array.from(document.body.querySelectorAll('[data-slot="undo-dialog"] button')).find(
    (candidate) => candidate.textContent?.trim() === text,
  ) as HTMLButtonElement
}

describe('ImportUndoDialog', () => {
  beforeEach(() => {
    document.body.replaceChildren()
  })

  it('asks to close from the cancel button, which keeps the focus where it is, and from the dialog', async () => {
    const wrapper = render()
    await flushPromises()

    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    dialogButton('Cancelar').dispatchEvent(press)
    dialogButton('Cancelar').click()
    wrapper.findComponent(Dialog).vm.$emit('update:open', false)

    expect(press.defaultPrevented).toBe(true)
    expect(wrapper.emitted('close')).toHaveLength(2)
  })

  it('asks to undo and waits while it is loading', async () => {
    const wrapper = render()
    await flushPromises()

    dialogButton('Desfazer').click()
    await wrapper.setProps({ loading: true })

    expect(wrapper.emitted('confirm')).toHaveLength(1)
    expect(dialogButton('Desfazer').disabled).toBe(true)
  })
  it('tells the movements of the compartments that will be removed, in a wallet only', async () => {
    render(walletItem)
    await flushPromises()

    expect(document.body.querySelector('[data-slot="undo-effects"]')!.textContent).toContain(
      'Remove 2 movimentações de cofrinho, do extrato do saldo livre e do histórico.',
    )
  })

  it('leaves the compartments out when the import moved none', async () => {
    render({ ...walletItem, result: { ...walletItem.result, compartments: 0 } } as ImportView)
    await flushPromises()

    expect(document.body.querySelector('[data-slot="undo-effects"]')!.textContent).not.toContain(
      'cofrinho',
    )
  })

  function effects() {
    return Array.from(document.body.querySelectorAll('[data-slot="undo-effects"] li')).map(
      (effect) => effect.textContent!.trim(),
    )
  }

  it('lists only the transfer in a wallet import that made nothing else', async () => {
    render({
      ...walletItem,
      result: { ...walletItem.result, created: 0, transfers: 1, compartments: 0 },
    } as ImportView)
    await flushPromises()

    expect(effects()).toEqual(['Devolve 1 transferência criada pela importação.'])
  })

  it('says nothing about transfers when none was linked', async () => {
    render({ ...walletItem, result: { ...walletItem.result, linked: 1 } } as ImportView)
    await flushPromises()

    expect(effects()).not.toContain(
      'Vínculos com transferências já registradas só são desfeitos; a transferência fica.',
    )
  })

  it('counts only the linked entries as payments undone, not the linked transfers', async () => {
    render({
      ...walletItem,
      result: { ...walletItem.result, created: 0, linked: 3, linkedTransfers: 2, compartments: 0 },
    } as ImportView)
    await flushPromises()

    expect(effects()).toEqual([
      'Desfaz o pagamento de 1 lançamento vinculado, que volta para em aberto.',
      'Vínculos com transferências já registradas só são desfeitos; a transferência fica.',
    ])
  })

  it('talks about no payment when only transfers were linked', async () => {
    render({
      ...walletItem,
      result: { ...walletItem.result, created: 0, linked: 2, linkedTransfers: 2, compartments: 0 },
    } as ImportView)
    await flushPromises()

    expect(effects()).toEqual([
      'Vínculos com transferências já registradas só são desfeitos; a transferência fica.',
    ])
  })

  it('leaves the list out when the import has nothing to undo', async () => {
    render({ ...item, result: { ...item.result, created: 0 }, reimbursement: null } as ImportView)
    await flushPromises()

    expect(document.body.querySelector('[data-slot="undo-effects"]')).toBeNull()
  })

  it('is md wide, by the width rule of the action dialogs', async () => {
    render()
    await flushPromises()

    expect(document.body.querySelector('[role="dialog"]')!.className).toContain('sm:max-w-md')
  })
})

describe('ImportUndoDialog reimbursement', () => {
  const reimbursement = {
    name: 'Reembolso exemplo',
    value: 120,
    costCenter: { id: 'cc-1', name: 'Casa', fullName: 'Casa' },
    classification: { id: 'cl-1', name: 'Reembolsos', type: 'INCOME' as const },
    state: 'OPEN' as const,
  }

  beforeEach(() => {
    document.body.replaceChildren()
  })

  function effect() {
    return document.body.querySelector('[data-slot="reimbursement-effect"]')
  }

  it('tells that the income of the reimbursement will be deleted', async () => {
    render({
      ...item,
      reimbursement: { ...reimbursement, movement: { id: 'm-1', status: 'OPEN' } },
    })
    await flushPromises()

    expect(effect()!.textContent!.replace(/\s/g, ' ')).toContain(
      'Exclui o reembolso “Reembolso exemplo”, de R$ 120,00.',
    )
  })

  it('leaves the effect out when the income is already gone', async () => {
    render({ ...item, reimbursement: { ...reimbursement, movement: null, state: 'DELETED' } })
    await flushPromises()

    expect(effect()).toBeNull()
  })

  it('leaves the effect out when the import has no reimbursement', async () => {
    render({ ...item, reimbursement: null })
    await flushPromises()

    expect(effect()).toBeNull()
  })
})
