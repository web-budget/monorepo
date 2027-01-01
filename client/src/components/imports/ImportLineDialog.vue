<script setup lang="ts">
import { Check, TriangleAlert } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import FilterCombobox from '@/components/forms/FilterCombobox.vue'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import ImportLineBadges from '@/components/imports/ImportLineBadges.vue'
import ImportLineValue from '@/components/imports/ImportLineValue.vue'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useDialogAnswers } from '@/composables/useDialogAnswers'
import { useNotification } from '@/composables/useNotification'
import { usePending } from '@/composables/usePending'
import { useServerErrors } from '@/composables/useServerErrors'
import { useImportsStore } from '@/stores/imports'
import { choicesOfCostCenters, choicesByName, choicesOfWallets } from '@/utils/choices'
import type {
  ClassificationListView,
  CostCenterListView,
  ImportAction,
  ImportCandidateView,
  ImportLineUpdateForm,
  ImportLineView,
  ImportTarget,
  WalletListView,
} from '@/types'
import { MAX_INSTALLMENTS } from '@/schemas/recurringMovementSchema'
import { classificationTypeOf, isIncoming, LINKING_ACTIONS } from '@/utils/imports'
import { monthOf } from '@/utils/periods'
import { formatDayMonth, parseLocalDate } from '@/utils/localDate'
import { formatBare } from '@/utils/money'

const props = defineProps<{
  importId: string
  periodId: string
  target: ImportTarget
  line: ImportLineView | null
  balanceError?: string
  costCenters: CostCenterListView[]
  classifications: ClassificationListView[]
  wallets: WalletListView[]
}>()

const emit = defineEmits<{ close: [changed: boolean]; failed: [messages: string[]] }>()

const { t, n, locale } = useI18n()

function plain(value: number) {
  return formatBare(n, value)
}
const store = useImportsStore()
const errors = useServerErrors()
const lateErrors = useServerErrors()
const { answer, stillMounted } = useDialogAnswers(lateErrors)
const { showSuccess } = useNotification()

const original = ref<ImportLineView | null>(null)
const working = ref<ImportLineView | null>(null)
const candidates = ref<ImportCandidateView[]>([])
const changed = ref(false)
const name = ref('')
const costCenter = ref('')
const classification = ref('')
const wallet = ref('')
const compartment = ref('')
const link = ref('')
const installment = ref('')
const installments = ref('')
const { values, setFieldValue } = useForm({ initialValues: { duration: 'installments' } })

const action = computed(() => working.value?.action)
const openEnded = computed(() => values.duration === 'open-ended')
const installmentsInvalid = computed(
  () =>
    action.value === 'CREATE_RECURRING' &&
    !openEnded.value &&
    !(
      Number(installment.value) >= 1 &&
      Number(installments.value) >= 1 &&
      Number(installment.value) <= Number(installments.value) &&
      Number(installments.value) <= MAX_INSTALLMENTS
    ),
)
const durationOptions = computed(() => [
  { value: 'installments', label: t('imports.draft.duration.installments') },
  { value: 'open-ended', label: t('imports.draft.duration.open-ended') },
])
const linking = computed(() => action.value !== undefined && LINKING_ACTIONS.includes(action.value))
const compartmentOptions = computed(() =>
  candidates.value
    .filter((item) => item.kind === 'COMPARTMENT')
    .map((item) => ({ value: item.id, label: `${item.name} · ${plain(item.value)}` })),
)
const actionOptions = computed(() =>
  working.value!.allowedActions.map((value) => ({
    value,
    label: t(`imports.draft.actions.${value}`),
  })),
)
const costCenterOptions = computed(() => choicesOfCostCenters(props.costCenters))
const classificationType = computed(() => classificationTypeOf(props.target, working.value!))
const classificationOptions = computed(() =>
  choicesByName(props.classifications.filter((item) => item.type === classificationType.value)),
)
const walletOptions = computed(() => choicesOfWallets(props.wallets))
const linkOptions = computed(() => {
  const own = working.value?.link
  const list =
    own && !candidates.value.some((item) => key(item) === key(own))
      ? [own, ...candidates.value]
      : candidates.value
  return list.map((item) => ({ value: key(item), label: describe(item) }))
})
const chosen = computed(() => {
  const own = working.value?.link
  return [...candidates.value, ...(own ? [own] : [])].find((item) => key(item) === link.value)
})
const chosenSource = computed(() =>
  chosen.value?.costCenter && chosen.value.classification
    ? `${chosen.value.costCenter.name} · ${chosen.value.classification.name}`
    : '',
)
const title = computed(() =>
  working.value
    ? `${t('imports.draft.dialog.title')} ${formatDayMonth(parseLocalDate(working.value.postedOn), locale.value)}`
    : '',
)
const linkLabel = computed(() => t(`imports.draft.fields.link.${action.value}`))

function key(candidate: Pick<ImportCandidateView, 'kind' | 'id'>) {
  return `${candidate.kind}:${candidate.id}`
}

function describe(candidate: ImportCandidateView) {
  const period = candidate.financialPeriod
  const other = period && period.id !== props.periodId ? ` · ${monthOf(period.name)}` : ''
  return `${candidate.name} · ${n(candidate.value, 'currency')}${other}`
}

function fill(line: ImportLineView) {
  working.value = line
  name.value = line.name
  costCenter.value = line.costCenter?.id ?? ''
  classification.value = line.classification?.id ?? ''
  wallet.value = line.wallet?.id ?? ''
  compartment.value = line.compartment?.id ?? ''
  link.value = line.link ? key(line.link) : ''
  installment.value = line.installment ? String(line.installment) : ''
  installments.value = line.installments ? String(line.installments) : ''
  setFieldValue('duration', line.installments ? 'installments' : 'open-ended')
}

const loadLatestCandidates = usePending().latestOnly()

async function loadCandidates() {
  candidates.value = []
  const wanted = linking.value || action.value === 'COMPARTMENT'
  await errors.run(() =>
    loadLatestCandidates(
      async () => (wanted ? await store.candidates(props.importId, working.value!.id) : []),
      (found) => {
        candidates.value = found
      },
    ),
  )
}

watch(
  () => props.line,
  async (line) => {
    errors.clear()
    changed.value = false
    if (line) {
      original.value = line
      fill(line)
      await loadCandidates()
    }
  },
  { immediate: true },
)

function isShown(lineId: string) {
  return props.line?.id === lineId
}

async function send(lineId: string, about: string, action: () => Promise<unknown>) {
  const sent = await answer(action, { errors, about, isOpen: () => isShown(lineId) })
  if (lateErrors.messages.value.length > 0) {
    emit('failed', lateErrors.messages.value)
    lateErrors.clear()
  }
  return sent
}

async function changeAction(value: string) {
  if (value === '' || value === action.value) {
    return
  }
  const { id: lineId, name: lineName } = working.value!
  const saved = await send(lineId, lineName, async () => {
    const update = await store.updateLine(props.importId, lineId, {
      action: value as ImportAction,
    })
    if (isShown(lineId)) {
      fill(update)
      changed.value = true
    }
  })
  if (saved && stillMounted() && isShown(lineId)) {
    await loadCandidates()
  }
}

function payload(): ImportLineUpdateForm {
  const form: ImportLineUpdateForm = { name: name.value.trim() || undefined }
  if (action.value === 'CREATE' || action.value === 'CREATE_RECURRING') {
    form.costCenter = costCenter.value || undefined
    form.classification = classification.value || undefined
  }
  if (action.value === 'CREATE_RECURRING') {
    if (openEnded.value) {
      form.openEnded = true
    } else {
      form.installment = Number(installment.value)
      form.installments = Number(installments.value)
    }
  }
  if (action.value === 'TRANSFER') {
    form.wallet = wallet.value || undefined
  }
  if (action.value === 'COMPARTMENT') {
    form.compartment = compartment.value || undefined
  }
  if (linking.value && chosen.value) {
    form.link = { kind: chosen.value.kind, id: chosen.value.id }
  }
  return form
}

async function dismiss() {
  if (!changed.value) {
    emit('close', false)
    return
  }
  const { id, name: lineName, action, link, wallet, compartment } = original.value!
  const reverted = await send(id, lineName, () =>
    store.updateLine(props.importId, id, {
      action,
      link: link ? { kind: link.kind, id: link.id } : undefined,
      wallet: wallet?.id,
      compartment: compartment?.id,
    }),
  )
  if (reverted && isShown(id)) {
    emit('close', true)
  }
}

async function save() {
  const { id: lineId, name: lineName } = working.value!
  await send(lineId, lineName, async () => {
    const update = await store.updateLine(props.importId, lineId, payload())
    if (update.propagatedLines) {
      showSuccess('imports.draft.propagated', undefined, true, {
        count: update.propagatedLines,
        name: update.name,
      })
    }
    if (isShown(lineId)) {
      emit('close', true)
    }
  })
}
</script>

<template>
  <ActionDialog
    :open="line !== null"
    :title="title"
    :description="working?.description"
    description-hidden
    width="lg"
    :messages="errors.messages.value"
    :confirm-label="$t('form.save')"
    :confirm-icon="Check"
    :confirm-disabled="installmentsInvalid"
    :loading="store.loading"
    :dismiss-disabled="store.loading"
    form
    data-slot="line-dialog"
    @close="dismiss()"
    @confirm="save()"
  >
    <template v-if="working">
      <div class="bg-muted/40 grid gap-2 rounded-md border px-3 py-2.5" data-slot="line-file">
        <div class="flex items-start justify-between gap-3">
          <span
            class="text-muted-foreground min-w-0 font-mono text-xs [overflow-wrap:anywhere]"
            aria-hidden="true"
          >
            {{ working.description }}
          </span>
          <ImportLineValue class="shrink-0" :value="working.value" bare />
        </div>
        <ImportLineBadges
          :line="working"
          :balance-error="balanceError"
          hide-installment
          memory-label
        />
      </div>
      <div class="grid gap-4">
        <div class="grid gap-2">
          <Label for="import-line-name">{{ $t('imports.draft.fields.name') }}</Label>
          <Input id="import-line-name" v-model="name" maxlength="150" />
        </div>
        <FilterSelect
          v-if="actionOptions.length > 1"
          :label="$t('imports.draft.fields.action')"
          :options="actionOptions"
          :model-value="working.action"
          :disabled="store.loading"
          @update:model-value="changeAction"
        />
        <SegmentedField
          v-if="action === 'CREATE_RECURRING'"
          name="duration"
          :label="$t('imports.draft.fields.duration')"
          :options="durationOptions"
        />
        <div
          v-if="action === 'CREATE_RECURRING' && !openEnded"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div class="grid gap-2">
            <Label for="import-line-installment">
              {{ $t('imports.draft.fields.installment') }}
            </Label>
            <Input
              id="import-line-installment"
              v-model="installment"
              type="number"
              min="1"
              :max="installments"
              required
            />
          </div>
          <div class="grid gap-2">
            <Label for="import-line-installments">
              {{ $t('imports.draft.fields.installments') }}
            </Label>
            <Input
              id="import-line-installments"
              v-model="installments"
              type="number"
              min="1"
              :max="MAX_INSTALLMENTS"
              required
            />
          </div>
        </div>
        <div
          v-if="action === 'CREATE' || action === 'CREATE_RECURRING'"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <FilterCombobox
            v-model="costCenter"
            :label="$t('imports.draft.fields.cost-center')"
            :none-label="$t('imports.draft.choose')"
            :options="costCenterOptions"
            :search-placeholder="$t('cost-center.combobox.search')"
            :empty-message="$t('cost-center.combobox.empty')"
          />
          <FilterCombobox
            v-model="classification"
            :label="
              $t(
                classificationType === 'INCOME'
                  ? 'imports.draft.fields.income-classification'
                  : 'imports.draft.fields.classification',
              )
            "
            :none-label="$t('imports.draft.choose')"
            :options="classificationOptions"
            :search-placeholder="$t('classification.combobox.search')"
            :empty-message="$t('classification.combobox.empty')"
          />
        </div>
        <div v-if="linking" class="grid gap-1.5">
          <FilterSelect
            v-model="link"
            :label="linkLabel"
            :none-label="$t('imports.draft.choose')"
            :options="linkOptions"
          />
          <span v-if="chosenSource" class="text-muted-foreground text-xs" data-slot="link-source">
            {{ chosenSource }}
          </span>
        </div>
        <FilterSelect
          v-if="action === 'TRANSFER'"
          v-model="wallet"
          :label="$t('imports.draft.fields.wallet-to')"
          :none-label="$t('imports.draft.choose')"
          :options="walletOptions"
        />
        <FilterSelect
          v-if="action === 'COMPARTMENT'"
          v-model="compartment"
          :label="
            $t(
              isIncoming(working)
                ? 'imports.draft.fields.compartment-withdraw'
                : 'imports.draft.fields.compartment-save',
            )
          "
          :none-label="$t('imports.draft.choose')"
          :options="compartmentOptions"
        />
        <Alert v-if="working.differentValue" variant="attention" data-slot="difference-alert">
          <TriangleAlert />
          <AlertTitle>
            {{
              $t('imports.draft.difference-alert.title', {
                linked: plain(working.link!.value),
                file: plain(Math.abs(working.value)),
              })
            }}
          </AlertTitle>
        </Alert>
      </div>
    </template>
  </ActionDialog>
</template>
