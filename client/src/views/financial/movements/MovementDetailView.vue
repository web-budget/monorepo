<script setup lang="ts">
import {
  Banknote,
  CalendarRange,
  CircleDollarSign,
  Clock,
  CreditCard,
  Lock,
  ScrollText,
  Undo2,
} from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import { computed, watch } from 'vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import DateTimeDisplay from '@/components/common/DateTimeDisplay.vue'
import DetailCard from '@/components/common/DetailCard.vue'
import DetailField from '@/components/common/DetailField.vue'
import DetailSection from '@/components/common/DetailSection.vue'
import EstimatedBadge from '@/components/movements/EstimatedBadge.vue'
import InformValueDialog from '@/components/movements/InformValueDialog.vue'
import MovementStatusBadge from '@/components/movements/MovementStatusBadge.vue'
import MovementTypeBadge from '@/components/movements/MovementTypeBadge.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import PayMovementDialog from '@/components/movements/PayMovementDialog.vue'
import UndoPaymentDialog from '@/components/movements/UndoPaymentDialog.vue'
import { Button } from '@/components/ui/button'
import { useActiveCards } from '@/composables/useActiveCards'
import { useActiveWallets } from '@/composables/useActiveWallets'
import { useCrudDetail } from '@/composables/useCrudDetail'
import { useMovementActions } from '@/composables/useMovementActions'
import { useServerErrors } from '@/composables/useServerErrors'
import { useMovementsStore } from '@/stores/movements'
import { parseLocalDate } from '@/utils/localDate'
import { daysOverdue } from '@/utils/movements'

const props = defineProps<{ id: string }>()

const store = useMovementsStore()
const { movement, loading } = storeToRefs(store)

const { messages, clearErrors, changeToUpdate, remove } = useCrudDetail({
  routeName: 'movements',
  entity: 'movement',
  id: () => props.id,
  name: () => movement.value?.name,
  findOne: store.findOne,
  remove: store.remove,
})

const activeWallets = useActiveWallets()
const activeCards = useActiveCards()
const walletErrors = useServerErrors()
const reloadErrors = useServerErrors()
const actions = useMovementActions(() => {
  clearErrors()
  return reloadErrors.run(() => store.findOne(props.id))
})

const periodClosed = computed(() => movement.value?.financialPeriod.status === 'CLOSED')
const paidInOpenPeriod = computed(() => movement.value?.status === 'PAID' && !periodClosed.value)
const locked = computed(() => movement.value?.status === 'PAID' || periodClosed.value)
const canPay = computed(() => movement.value?.status === 'OPEN' && !periodClosed.value)

let supportAsked = false
let support: Promise<unknown> | undefined

watch(
  () => (movement.value?.id === props.id ? canPay.value : undefined),
  (payable) => {
    if (payable === false) {
      supportAsked = false
    } else if (payable && !supportAsked) {
      supportAsked = true
      support = walletErrors.run(() => Promise.all([activeWallets.load(), activeCards.load()]))
    }
  },
  { immediate: true },
)
const canUndo = computed(() => paidInOpenPeriod.value)
const canInformValue = computed(() => canPay.value && movement.value?.estimated === true)

async function openPay() {
  const { id, name, type, value, estimated, invoice, financialPeriod, recurringMovement } =
    movement.value!
  await support
  if (id !== props.id) {
    return
  }
  actions.openPay({
    id,
    name,
    type,
    value,
    estimated,
    invoicePayment: Boolean(invoice),
    financialPeriod,
    suggestedCard: recurringMovement?.card?.id,
  })
}

function openInformValue() {
  const { id, name, type, value } = movement.value!
  actions.openInformValue({ id, name, type, value })
}

const viewTarget = computed(() => {
  const payment = movement.value?.payment
  if (payment?.card) {
    return {
      label: 'movement.actions.view-invoice',
      icon: CreditCard,
      to: payment.invoice
        ? { name: 'invoices.detail', params: { id: payment.invoice.id } }
        : {
            name: 'invoices',
            query: { card: payment.card.id, period: movement.value?.financialPeriod.id },
          },
    }
  }
  if (payment?.wallet) {
    return {
      label: 'movement.actions.view-statement',
      icon: ScrollText,
      to: { name: 'statement', query: { wallet: payment.wallet.id } },
    }
  }
  return null
})
</script>

<template>
  <DetailCard
    :title="movement?.name ?? $t('movement.form.detailing')"
    :loaded="Boolean(movement)"
    :back="{ name: 'movements' }"
    :messages="[
      ...messages,
      ...reloadErrors.messages.value,
      ...(movement ? [...actions.messages.value, ...walletErrors.messages.value] : []),
    ]"
    :readonly="locked"
    :hide-edit="Boolean(movement?.invoice || movement?.importReimbursement)"
    :edit-variant="canPay ? 'outline' : 'default'"
    :actions-class="canInformValue ? 'max-sm:grid max-sm:w-full max-sm:grid-cols-2' : undefined"
    @edit="changeToUpdate"
    @delete="remove"
  >
    <template #extra-actions>
      <Button v-if="canInformValue" type="button" variant="outline" @click="openInformValue()">
        <CircleDollarSign />{{ $t('movement.actions.inform-value') }}
      </Button>
      <Button v-if="movement?.invoice && !locked" as-child type="button" variant="outline">
        <RouterLink :to="{ name: 'invoices.detail', params: { id: movement.invoice.id } }">
          <CreditCard />{{ $t('movement.actions.view-the-invoice') }}
        </RouterLink>
      </Button>
      <Button v-if="canPay" type="button" @click="openPay()">
        <Banknote />{{
          $t(movement!.type === 'INCOME' ? 'movement.actions.receive' : 'movement.actions.pay')
        }}
      </Button>
    </template>
    <template v-if="movement && movement.status === 'PAID'" #footer>
      <Button v-if="viewTarget" as-child type="button" variant="outline">
        <RouterLink :to="viewTarget.to">
          <component :is="viewTarget.icon" />{{ $t(viewTarget.label) }}
        </RouterLink>
      </Button>
      <Button v-if="canUndo" type="button" variant="outline" @click="actions.openUndo(movement!)">
        <Undo2 />{{ $t('movement.actions.undo') }}
      </Button>
    </template>
    <template v-if="movement" #badge>
      <MovementStatusBadge
        :status="movement.status"
        :overdue="movement.overdue"
        :due-date="movement.dueDate"
        :on-card="Boolean(movement.payment?.card)"
      />
      <EstimatedBadge v-if="movement.estimated" />
    </template>
    <template v-if="movement">
      <div class="grid gap-3 border-b p-5 empty:hidden">
        <Alert v-if="paidInOpenPeriod" data-slot="paid-notice">
          <Lock />
          <AlertTitle>{{ $t('movement.notices.paid') }}</AlertTitle>
          <AlertDescription>{{ $t('movement.notices.paid-description') }}</AlertDescription>
        </Alert>
        <Alert v-if="periodClosed" data-slot="closed-notice">
          <Lock />
          <AlertTitle>
            {{ $t('movement.notices.closed', { name: movement.financialPeriod.name }) }}
          </AlertTitle>
          <AlertDescription>{{ $t('movement.notices.closed-description') }}</AlertDescription>
          <Button
            as-child
            type="button"
            variant="outline"
            size="sm"
            class="col-start-2 mt-1.5 w-fit"
          >
            <RouterLink :to="{ name: 'financial-periods' }">
              <CalendarRange />{{ $t('movement.notices.closed-action') }}
            </RouterLink>
          </Button>
        </Alert>
        <Alert v-if="movement.overdue" variant="attention" data-slot="overdue-notice">
          <Clock />
          <AlertTitle>
            {{
              $t('movement.notices.overdue', {
                date: $d(parseLocalDate(movement.dueDate), 'short'),
              })
            }}
          </AlertTitle>
          <AlertDescription>
            {{
              $t(
                'movement.notices.overdue-description',
                { days: daysOverdue(movement.dueDate) },
                daysOverdue(movement.dueDate),
              )
            }}
          </AlertDescription>
        </Alert>
      </div>
      <DetailSection :title="$t('movement.sections.identification')" columns="md:grid-cols-3">
        <DetailField :label="$t('movement.detail.name')" :value="movement.name" />
        <DetailField :label="$t('movement.detail.type')">
          <MovementTypeBadge :type="movement.type" />
        </DetailField>
        <DetailField :label="$t('movement.detail.value')">
          <CurrencyDisplay :value="movement.value" class="text-base font-semibold" />
        </DetailField>
        <DetailField :label="$t('movement.detail.due-date')" mono>
          <DateTimeDisplay fix-time :value="movement.dueDate" />
        </DetailField>
        <DetailField :label="$t('movement.detail.period')" :value="movement.financialPeriod.name" />
        <DetailField v-if="movement.importReimbursement" :label="$t('movement.detail.import')">
          <RouterLink
            :to="{ name: 'imports.detail', params: { id: movement.importReimbursement.id } }"
            class="underline underline-offset-2 [overflow-wrap:anywhere]"
          >
            {{ movement.importReimbursement.fileName }}
          </RouterLink>
        </DetailField>
        <DetailField v-if="movement.recurringMovement" :label="$t('movement.detail.recurring')">
          <RouterLink
            :to="`/financial/recurring-movements/${movement.recurringMovement.id}/detail`"
            class="underline underline-offset-2"
          >
            {{ movement.recurringMovement.name }}
          </RouterLink>
        </DetailField>
        <DetailField :label="$t('movement.detail.cost-center')">
          <template v-if="movement.costCenter">{{ movement.costCenter.fullName }}</template>
          <span v-else class="text-muted-foreground">—</span>
        </DetailField>
        <DetailField :label="$t('movement.detail.classification')">
          <template v-if="movement.classification">{{ movement.classification.name }}</template>
          <span v-else class="text-muted-foreground">—</span>
        </DetailField>
      </DetailSection>
      <DetailSection :title="$t('movement.sections.payment')" columns="md:grid-cols-3">
        <template v-if="movement.payment">
          <DetailField :label="$t('movement.detail.paid-on')" mono>
            <DateTimeDisplay fix-time :value="movement.payment.paidOn" />
          </DetailField>
          <DetailField :label="$t('movement.detail.movement-value')">
            <CurrencyDisplay :value="movement.payment.value" />
          </DetailField>
          <DetailField :label="$t('movement.detail.discount')">
            <CurrencyDisplay
              v-if="movement.payment.discount > 0"
              :value="movement.payment.discount"
            />
            <template v-else>{{ $t('movement.detail.discount-none') }}</template>
          </DetailField>
          <DetailField :label="$t('movement.detail.value-paid')">
            <CurrencyDisplay :value="movement.payment.valuePaid" class="text-base font-semibold" />
          </DetailField>
          <DetailField
            :label="$t('movement.detail.method')"
            :value="
              $t(
                movement.payment.card
                  ? 'movement.detail.method-card'
                  : 'movement.detail.method-wallet',
              )
            "
          />
          <DetailField
            :label="
              movement.payment.card ? $t('movement.detail.card') : $t('movement.detail.wallet')
            "
            :value="movement.payment.card?.name ?? movement.payment.wallet?.name"
          />
        </template>
        <p v-else class="text-muted-foreground text-sm">{{ $t('movement.detail.no-payment') }}</p>
      </DetailSection>
    </template>
  </DetailCard>
  <UndoPaymentDialog
    :movement="actions.undoTarget.value"
    :loading="loading"
    :messages="actions.undoMessages.value"
    @close="actions.closeUndo()"
    @confirm="actions.undoPayment"
  />
  <InformValueDialog
    :movement="actions.informValueTarget.value"
    :loading="loading"
    :messages="actions.informValueMessages.value"
    @close="actions.closeInformValue()"
    @confirm="actions.informValue"
  />
  <PayMovementDialog
    :movement="actions.payTarget.value"
    :wallets="activeWallets.wallets.value"
    :cards="activeCards.cards.value"
    :loading="loading"
    :balance-of="activeWallets.balanceOf"
    :messages="actions.payMessages.value"
    @close="actions.closePay()"
    @pay="actions.pay"
  />
</template>
