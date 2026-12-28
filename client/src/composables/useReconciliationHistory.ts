import { nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStatementStore } from '@/stores/statement'
import type { ReconciliationView } from '@/types'
import { DEFAULT_PAGE_SIZE } from '@/utils/pageRequest'
import {
  buildHistoryQuery,
  historySignature,
  RECONCILIATION_ROW_PREFIX,
  parseHistoryQuery,
} from '@/utils/reconciliationHistory'

export function useReconciliationHistory(walletId: () => string) {
  const route = useRoute()
  const router = useRouter()
  const store = useStatementStore()
  const errors = useServerErrors()
  const walletPath = route.path

  const reconciliations = ref<ReconciliationView[]>([])
  const total = ref(0)
  const current = ref(0)
  const size = ref(DEFAULT_PAGE_SIZE)
  const selectedId = ref('')
  const { loading, track, latestOnly } = usePending()
  const loadPage = latestOnly()
  const failed = ref(false)
  let knownSignature = historySignature(route.query)

  async function pageOfSelected(): Promise<number> {
    try {
      const position = await store.findReconciliationPosition(walletId(), selectedId.value)
      return Math.floor(position / size.value)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        selectedId.value = ''
        return 0
      }
      throw error
    }
  }

  function fetchPage(locate = async () => current.value) {
    return loadPage(
      async () => {
        const page = await locate()
        return { page, found: await store.findReconciliations(walletId(), page, size.value) }
      },
      ({ page, found }) => {
        current.value = page
        reconciliations.value = found.content
        total.value = found.page.totalElements
      },
    )
  }

  function writeRoute() {
    const query = buildHistoryQuery(route.query, {
      reconciliation: selectedId.value,
      current: current.value,
      size: size.value,
    })
    knownSignature = historySignature(query)
    if (historySignature(route.query) !== knownSignature) {
      void router.replace({ query })
    }
  }

  async function scrollToSelected() {
    await nextTick()
    document.getElementById(`${RECONCILIATION_ROW_PREFIX}${selectedId.value}`)?.scrollIntoView({
      block: 'center',
    })
  }

  function show(action: () => Promise<unknown>) {
    return track(async () => {
      failed.value = !(await errors.run(action))
    })
  }

  async function load() {
    knownSignature = historySignature(route.query)
    const query = parseHistoryQuery(route.query)
    selectedId.value = query.reconciliation
    size.value = query.size
    current.value = query.page ?? 0
    const locate = query.reconciliation !== '' && query.page === null ? pageOfSelected : undefined
    await show(() => fetchPage(locate))
    writeRoute()
    await scrollToSelected()
  }

  async function change(event: { currentPage: number; pageSize: number }) {
    current.value = event.currentPage
    size.value = event.pageSize
    await show(() => fetchPage())
    writeRoute()
  }

  async function restart() {
    selectedId.value = ''
    current.value = 0
    await show(() => fetchPage())
    writeRoute()
  }

  function retry() {
    return load()
  }

  onMounted(load)

  watch(walletId, load)

  watch(
    () => route.query,
    (query) => {
      if (route.path === walletPath && historySignature(query) !== knownSignature) {
        void load()
      }
    },
  )

  return {
    reconciliations,
    total,
    current,
    size,
    selectedId,
    loading,
    failed,
    messages: errors.messages,
    change,
    retry,
    restart,
  }
}
