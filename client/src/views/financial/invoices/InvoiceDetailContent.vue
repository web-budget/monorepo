<script setup lang="ts">
import { Ellipsis, Lock, LockOpen, FileUp, Plus, ReceiptText } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import SummaryCard from '@/components/common/SummaryCard.vue'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import CloseInvoiceDialog from '@/components/invoices/CloseInvoiceDialog.vue'
import InvoicePurchasesFilters from '@/components/invoices/InvoicePurchasesFilters.vue'
import InvoicePurchasesFooter from '@/components/invoices/InvoicePurchasesFooter.vue'
import InvoicePurchasesSkeleton from '@/components/invoices/InvoicePurchasesSkeleton.vue'
import InvoicePurchasesTable from '@/components/invoices/InvoicePurchasesTable.vue'
import InvoiceStatusBadge from '@/components/invoices/InvoiceStatusBadge.vue'
import InvoiceSubtotals from '@/components/invoices/InvoiceSubtotals.vue'
import ItemsTableState from '@/components/listing/ItemsTableState.vue'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCloseInvoice } from '@/composables/useCloseInvoice'
import { useConfirmDialog } from '@/composables/useConfirmDialog'
import { useInvoicePurchaseFilters } from '@/composables/useInvoicePurchaseFilters'
import { useNotification } from '@/composables/useNotification'
import { useServerErrors } from '@/composables/useServerErrors'
import { useStillMounted } from '@/composables/useStillMounted'
import { useInvoicesStore } from '@/stores/invoices'
import { useMovementsStore } from '@/stores/movements'
import { markHandled } from '@/utils/handledErrors'

const props = defineProps<{ id: string }>()

const { t } = useI18n()
const router = useRouter()
const store = useInvoicesStore()
const movements = useMovementsStore()
const { purchases: loadedPurchases, purchasesInvoice } = storeToRefs(store)
const { confirm } = useConfirmDialog()
const { showSuccess } = useNotification()
const { messages, run, clear } = useServerErrors()
const stillMounted = useStillMounted()
const purchases = computed(() => (purchasesInvoice.value === props.id ? loadedPurchases.value : []))
const purchaseFilters = useInvoicePurchaseFilters(purchases)

const invoice = computed(() => (store.invoice?.id === props.id ? store.invoice : null))
const payment = computed(() => invoice.value?.payment ?? null)
const open = computed(() => invoice.value?.status === 'OPEN')

const loadingPurchases = ref(true)
const awaitingPurchases = computed(() => loadingPurchases.value && purchases.value.length === 0)

const loadErrors = useServerErrors()
const loadFailed = ref(false)

async function read(id: string) {
  const purchasesLoaded = store.findPurchases(id)
  purchasesLoaded.catch(markHandled)
  const loaded = await store.findOne(id)
  if (loaded.id !== id) {
    return
  }
  await purchasesLoaded
}

async function load(id: string) {
  loadFailed.value = false
  loadingPurchases.value = true
  loadFailed.value = !(await loadErrors.run(() => read(id)))
  loadingPurchases.value = false
}

const closing = useCloseInvoice(() => load(props.id))

watch(
  () => props.id,
  (id) => {
    loadedPurchases.value = []
    return load(id)
  },
  { immediate: true },
)

function openPurchase(purchase: { id: string }) {
  return router.push({ name: 'purchases.detail', params: { id: purchase.id } })
}

function newPurchaseTarget() {
  return {
    name: 'purchases.create',
    query: { card: invoice.value?.card.id, period: invoice.value?.financialPeriod.id },
  }
}

function importTarget() {
  return {
    name: 'imports.create',
    query: { card: invoice.value?.card.id, period: invoice.value?.financialPeriod.id },
  }
}

async function deletePayment() {
  const target = payment.value
  const confirmed = await confirm({
    destructive: true,
    title: t('credit-card-invoice.delete-payment.title'),
    description: t('credit-card-invoice.delete-payment.description', {
      card: invoice.value?.card.name,
    }),
    confirmLabel: t('credit-card-invoice.delete-payment.confirm'),
  })
  if (!confirmed || !target) {
    return
  }
  clear()
  try {
    await movements.remove(target.id)
  } catch (error) {
    if (stillMounted()) {
      await run(() => Promise.reject(error))
    }
    return
  }
  showSuccess('credit-card-invoice.toast.reopened', 'credit-card-invoice.toast.reopened-detail')
  if (stillMounted()) {
    await load(props.id)
  }
}
</script>

<template>
  <PageContainer>
    <PageHeader
      :title="invoice?.card.name ?? $t('credit-card-invoice.detail.title')"
      :description="invoice?.financialPeriod.name"
      actions-class="max-md:w-full"
    >
      <template v-if="invoice" #title-extra>
        <span class="text-muted-foreground font-mono text-lg font-normal"
          >••{{ invoice.card.lastFourDigits }}</span
        >
      </template>
      <template v-if="invoice" #badge><InvoiceStatusBadge :status="invoice.status" /></template>
      <template v-if="invoice" #actions>
        <template v-if="open">
          <Button as-child variant="outline" class="max-md:flex-1">
            <RouterLink :to="importTarget()">
              <FileUp />{{ $t('credit-card-invoice.actions.import') }}
            </RouterLink>
          </Button>
          <Button
            v-if="invoice.purchaseCount > 0"
            type="button"
            variant="outline"
            class="max-md:flex-1"
            @click="closing.open(invoice)"
          >
            <Lock />{{ $t('credit-card-invoice.actions.close') }}
          </Button>
          <Button as-child class="max-md:flex-1">
            <RouterLink :to="newPurchaseTarget()">
              <Plus />{{ $t('credit-card-invoice.actions.new-purchase') }}
            </RouterLink>
          </Button>
        </template>
        <template v-else>
          <Button v-if="payment" as-child variant="outline" class="max-md:flex-1">
            <RouterLink :to="{ name: 'movements.detail', params: { id: payment.id } }">
              <ReceiptText />{{ $t('credit-card-invoice.actions.view-payment') }}
            </RouterLink>
          </Button>
          <DropdownMenu v-if="payment && invoice.status === 'CLOSED'">
            <DropdownMenuTrigger as-child>
              <Button
                type="button"
                variant="outline"
                size="icon"
                :aria-label="$t('credit-card-invoice.detail.more-actions')"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="min-w-60">
              <DropdownMenuItem variant="destructive" @select="deletePayment()">
                <LockOpen />{{ $t('credit-card-invoice.actions.delete-payment') }}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </template>
      </template>
    </PageHeader>
    <ServerErrorAlert :messages="[...messages, ...closing.messages.value]" />
    <div v-if="invoice" class="grid grid-cols-1 gap-3 md:grid-cols-3 *:min-w-0" data-slot="summary">
      <SummaryCard
        :label="$t('credit-card-invoice.detail.total')"
        :value="invoice.value"
        :signed="invoice.value < 0"
      />
      <SummaryCard :label="$t('credit-card-invoice.detail.purchases')">
        <template #value>
          {{ awaitingPurchases || loadFailed ? invoice.purchaseCount : purchases.length }}
        </template>
      </SummaryCard>
      <SummaryCard :label="$t('credit-card-invoice.detail.due-date')">
        <template #value>
          <template v-if="open || !invoice.dueDate">—</template>
          <DateTimeDisplay v-else fix-time :value="invoice.dueDate" />
        </template>
      </SummaryCard>
    </div>
    <Card v-if="loadFailed" class="gap-0 py-0">
      <ItemsTableState
        kind="error"
        :message="loadErrors.messages.value[0] ?? $t('crud.list.error.description')"
        @retry="load(props.id)"
      />
    </Card>
    <template v-else-if="invoice">
      <InvoicePurchasesSkeleton v-if="awaitingPurchases" />
      <Card v-else-if="purchases.length === 0" class="gap-0 py-0">
        <ListStateCompact
          data-slot="no-purchases"
          :message="$t('credit-card-invoice.detail.no-purchases')"
        >
          <Button v-if="open" as-child variant="outline" size="sm">
            <RouterLink :to="newPurchaseTarget()">
              <Plus />{{ $t('credit-card-invoice.actions.new-purchase') }}
            </RouterLink>
          </Button>
        </ListStateCompact>
      </Card>
      <template v-else>
        <InvoiceSubtotals
          :subtotals="purchaseFilters.subtotals.value"
          :dimension="purchaseFilters.dimension.value"
          :selected="purchaseFilters.filters.value[purchaseFilters.dimension.value]"
          @update:dimension="purchaseFilters.setDimension"
          @select="purchaseFilters.selectSubtotal"
        />
        <InvoicePurchasesFilters
          v-model:text="purchaseFilters.draftText.value"
          :cost-center="purchaseFilters.filters.value.costCenter"
          :classification="purchaseFilters.filters.value.classification"
          :cost-center-options="purchaseFilters.costCenterOptions.value"
          :classification-options="purchaseFilters.classificationOptions.value"
          :filtered="purchaseFilters.filtered.value"
          :groups-toggle="purchaseFilters.groupsToggle.value"
          @update:cost-center="purchaseFilters.setCostCenter"
          @update:classification="purchaseFilters.setClassification"
          @search="purchaseFilters.applyText"
          @reset-search="purchaseFilters.resetText"
          @clear="purchaseFilters.clear"
          @toggle-groups="purchaseFilters.toggleAllGroups"
        />
        <Card class="gap-0 overflow-clip py-0" data-slot="purchases-card">
          <InvoicePurchasesTable
            :groups="purchaseFilters.groups.value"
            :dimension="purchaseFilters.dimension.value"
            :expanded="purchaseFilters.expanded.value"
            :search-text="purchaseFilters.filters.value.text"
            @toggle-group="purchaseFilters.toggleGroup"
            @open-purchase="openPurchase"
            @clear="purchaseFilters.clear"
          />
          <InvoicePurchasesFooter
            :shown="purchaseFilters.visible.value.length"
            :total="purchases.length"
            :sum="purchaseFilters.sum.value"
            :filtered="purchaseFilters.filtered.value"
            :payment="payment"
          />
        </Card>
      </template>
    </template>
  </PageContainer>
  <CloseInvoiceDialog
    v-bind="closing.dialog.value"
    @close="closing.cancel"
    @confirm="closing.confirm"
  />
</template>
