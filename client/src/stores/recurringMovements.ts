import { defineStore } from 'pinia'
import { ref } from 'vue'
import { recurringMovementsApi } from '@/api/recurringMovements'
import { useCrudResource } from '@/composables/useCrudResource'
import type {
  MovementType,
  PageQuery,
  RecurringExtraLaunchForm,
  RecurringLaunchEntryView,
  RecurringMovementQuery,
  RecurringMovementStatusFilter,
  RecurringValueForm,
  RecurringValueView,
} from '@/types'
import type { ExtraQuery } from '@/utils/listQuery'
import { createPageRequest, createPageResponse, type PageResponse } from '@/utils/pageRequest'

export const RECURRING_FILTER_KEYS = ['type']

const LAUNCHES_SIZE = 12

export function toRecurringMovementQuery(
  query: PageQuery,
  filters: ExtraQuery,
): RecurringMovementQuery {
  const status = query.status as RecurringMovementStatusFilter | undefined
  return {
    filter: query.filter || undefined,
    type: (filters.type as MovementType | undefined) || undefined,
    ended: status === 'FINISHED' ? true : status === 'ACTIVE' ? false : undefined,
    page: query.page,
    size: query.size,
    sort: query.sort,
  }
}

export const useRecurringMovementsStore = defineStore('recurringMovements', () => {
  const filters = ref<ExtraQuery>({})
  const values = ref<PageResponse<RecurringValueView>>(createPageResponse())
  const launches = ref<RecurringLaunchEntryView[]>([])

  const resource = useCrudResource(
    {
      findAll: (query) =>
        recurringMovementsApi.findAll(toRecurringMovementQuery(query, filters.value)),
      counts: (query) =>
        recurringMovementsApi.counts(toRecurringMovementQuery(query, filters.value)),
      findById: recurringMovementsApi.findById,
      create: recurringMovementsApi.create,
      update: recurringMovementsApi.update,
      remove: recurringMovementsApi.remove,
    },
    () =>
      createPageRequest<RecurringMovementStatusFilter>({
        status: 'ACTIVE',
        sortField: 'name',
        direction: 'asc',
      }),
  )

  const loadValues = resource.latest()
  const loadLaunches = resource.latest()

  async function findValues(id: string, page: number, size: number) {
    await loadValues(
      () => recurringMovementsApi.findValues(id, { page, size }),
      (response) => {
        values.value = { content: response.content, ...response.page }
      },
    )
  }

  async function findLaunches(id: string) {
    await loadLaunches(
      () => recurringMovementsApi.findLaunches(id, { page: 0, size: LAUNCHES_SIZE }),
      (response) => {
        launches.value = response.content
      },
    )
  }

  function readjust(id: string, form: RecurringValueForm) {
    return resource.write(
      () => recurringMovementsApi.readjust(id, form),
      (readjusted) => {
        if (resource.current.value?.id === readjusted.id) {
          resource.current.value = readjusted
        }
      },
    )
  }

  function launchExtra(id: string, form: RecurringExtraLaunchForm) {
    return resource.track(() => recurringMovementsApi.launchExtra(id, form))
  }

  function reset() {
    filters.value = {}
    values.value = createPageResponse()
    launches.value = []
    resource.reset()
  }

  return {
    recurringMovement: resource.current,
    filters,
    values,
    launches,
    pageRequest: resource.pageRequest,
    pageResponse: resource.pageResponse,
    loading: resource.loading,
    findAll: resource.findAll,
    counts: () => resource.counts(true),
    findOne: resource.findOne,
    create: resource.create,
    update: resource.update,
    remove: resource.remove,
    findValues,
    findLaunches,
    readjust,
    launchExtra,
    reset,
  }
})
