import { defineStore } from 'pinia'
import { ref } from 'vue'
import { movementsApi } from '@/api/movements'
import { useCrudResource } from '@/composables/useCrudResource'
import type {
  BatchPaymentForm,
  MovementQuery,
  PaymentForm,
  MovementStatus,
  MovementStatusFilter,
  MovementType,
  MovementView,
  PageQuery,
} from '@/types'
import { markHandled } from '@/utils/handledErrors'
import type { ExtraQuery } from '@/utils/listQuery'
import { createPageRequest, toPageQuery } from '@/utils/pageRequest'
import { ALL_PERIODS } from '@/utils/periods'

export const MOVEMENT_ADVANCED_KEYS = [
  'type',
  'costCenter',
  'classification',
  'dueFrom',
  'dueTo',
  'overdue',
]

export const MOVEMENT_FILTER_KEYS = ['period', ...MOVEMENT_ADVANCED_KEYS]

export function toMovementQuery(query: PageQuery, filters: ExtraQuery): MovementQuery {
  const status = query.status as MovementStatusFilter
  return {
    filter: query.filter || undefined,
    statuses: status === 'ALL' || status === undefined ? undefined : [status as MovementStatus],
    type: (filters.type as MovementType | undefined) || undefined,
    costCenter: filters.costCenter || undefined,
    classification: filters.classification || undefined,
    overdue: filters.overdue === 'true' ? true : undefined,
    financialPeriods:
      filters.period && filters.period !== ALL_PERIODS ? [filters.period] : undefined,
    dueFrom: filters.dueFrom || undefined,
    dueTo: filters.dueTo || undefined,
    page: query.page,
    size: query.size,
    sort: query.sort,
  }
}

export const useMovementsStore = defineStore('movements', () => {
  const filters = ref<ExtraQuery>({})

  const resource = useCrudResource(
    {
      findAll: (query) => movementsApi.findAll(toMovementQuery(query, filters.value)),
      counts: (query) => movementsApi.counts(toMovementQuery(query, filters.value)),
      findById: movementsApi.findById,
      create: movementsApi.create,
      update: movementsApi.update,
      remove: movementsApi.remove,
    },
    () => createPageRequest<MovementStatusFilter>({ status: 'ALL' }),
  )

  async function countWith(extra: ExtraQuery): Promise<number | null> {
    try {
      const query = toPageQuery({ ...resource.pageRequest.value, current: 0, size: 1 })
      const { page } = await movementsApi.findAll({
        ...toMovementQuery(query, extra),
        sort: undefined,
      })
      return page.totalElements
    } catch (error) {
      markHandled(error)
      return null
    }
  }

  function write(load: () => Promise<MovementView>) {
    return resource.write(load, (changed) => {
      if (!resource.current.value || resource.current.value.id === changed.id) {
        resource.current.value = changed
      }
    })
  }

  function reset() {
    filters.value = {}
    resource.reset()
  }

  return {
    movement: resource.current,
    filters,
    pageRequest: resource.pageRequest,
    pageResponse: resource.pageResponse,
    loading: resource.loading,
    findAll: resource.findAll,
    counts: () => resource.counts(true),
    countWith,
    findOne: resource.findOne,
    create: resource.create,
    update: resource.update,
    remove: resource.remove,
    suggestedCardOf: async (id: string) =>
      (await movementsApi.findById(id)).recurringMovement?.card?.id ?? null,
    pay: (id: string, form: PaymentForm) => write(() => movementsApi.pay(id, form)),
    informValue: (id: string, value: number) => write(() => movementsApi.informValue(id, value)),
    payAll: (form: BatchPaymentForm) => resource.track(() => movementsApi.payAll(form)),
    undoPayment: (id: string) => write(() => movementsApi.undoPayment(id)),
    reset,
  }
})
