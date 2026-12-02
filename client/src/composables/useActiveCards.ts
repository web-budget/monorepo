import { ref } from 'vue'
import { financialCardsApi } from '@/api/financialLookups'
import type { CardListView } from '@/types'

const CARDS_PAGE_SIZE = 100

export function useActiveCards() {
  const cards = ref<CardListView[]>([])

  async function load() {
    const page = await financialCardsApi.findAll({
      status: 'ACTIVE',
      size: CARDS_PAGE_SIZE,
      sort: 'name,asc',
    })
    cards.value = page.content
  }

  return { cards, load }
}
