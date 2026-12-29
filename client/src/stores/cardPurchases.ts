import { defineStore } from 'pinia'
import { ref } from 'vue'
import { cardPurchasesApi } from '@/api/cardPurchases'
import { usePending } from '@/composables/usePending'
import type { CardPurchaseCreateForm, CardPurchaseUpdateForm, CardPurchaseView } from '@/types'

export const useCardPurchasesStore = defineStore('card-purchases', () => {
  const purchase = ref<CardPurchaseView | null>(null)
  const { loading, track, write, latest, discard } = usePending()
  const loadRecord = latest()

  function findOne(id: string): Promise<CardPurchaseView> {
    purchase.value = null
    return loadRecord(
      () => cardPurchasesApi.findById(id),
      (found) => {
        purchase.value = found
      },
    )
  }

  function create(form: CardPurchaseCreateForm): Promise<string> {
    return track(() => cardPurchasesApi.create(form))
  }

  function update(id: string, form: CardPurchaseUpdateForm): Promise<CardPurchaseView> {
    return write(
      () => cardPurchasesApi.update(id, form),
      (updated) => {
        if (purchase.value?.id === updated.id) {
          purchase.value = updated
        }
      },
    )
  }

  async function remove(id: string): Promise<void> {
    await write(
      () => cardPurchasesApi.remove(id),
      () => {
        if (purchase.value?.id === id) {
          purchase.value = null
        }
      },
    )
  }

  function reset() {
    discard()
    purchase.value = null
  }

  return { purchase, loading, findOne, create, update, remove, reset }
})
