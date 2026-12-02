<script setup lang="ts">
import { Check, TriangleAlert } from 'lucide-vue-next'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FilterCombobox from '@/components/forms/FilterCombobox.vue'
import FilterSelect from '@/components/forms/FilterSelect.vue'
import SegmentedField from '@/components/forms/SegmentedField.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import ImportLineBadges from '@/components/imports/ImportLineBadges.vue'
import ImportLineValue from '@/components/imports/ImportLineValue.vue'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useServerErrors } from '@/composables/useServerErrors'
import { useImportsStore } from '@/stores/imports'
import type {
  ClassificationListView,
  CostCenterListView,
  ImportAction,
  ImportCandidateView,
  ImportLineUpdateForm,
  ImportLineUpdateView,
  ImportLineView,
  WalletListView,
} from '@/types'
import { isIncoming, LINKING_ACTIONS } from '@/utils/imports'
import { periodMonth } from '@/utils/invoices'
import { formatDayMonth, parseLocalDate } from '@/utils/localDate'
import { formatBare } from '@/utils/money'
import { walletLabel } from '@/utils/walletLabel'

const props = defineProps<{
  importId: string
  periodId: string
  line: ImportLineView | null
  balanceError?: string
  costCenters: CostCenterListView[]
  classifications: ClassificationListView[]
  wallets: WalletListView[]
}>()

const emit = defineEmits<{ close: [changed: boolean, update?: ImportLineUpdateView] }>()

const { t, n, locale } = useI18n()

function plain(value: number) {
  return formatBare(n, value)
}
const store = useImportsStore()
const errors = useServerErrors()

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
const installmentsMissing = computed(
  () =>
    action.value === 'CREATE_RECURRING' &&
    !openEnded.value &&
    !(Number(installment.value) >= 1 && Number(installments.value) >= 1),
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
const costCenterOptions = computed(() =>
  props.costCenters.map((item) => ({ value: item.id, label: item.fullName })),
)
const classificationOptions = computed(() => {
  const type = isIncoming(working.value!) ? 'INCOME' : 'EXPENSE'
  return props.classifications
    .filter((item) => item.type === type)
    .map((item) => ({ value: item.id, label: item.name }))
})
const walletOptions = computed(() =>
  props.wallets.map((item) => ({ value: item.id, label: walletLabel(item) })),
)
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
const linkLabel = computed(() => t(`imports.draft.fields.link.${action.value}`))

function key(candidate: Pick<ImportCandidateView, 'kind' | 'id'>) {
  return `${candidate.kind}:${candidate.id}`
}

function describe(candidate: ImportCandidateView) {
  const period = candidate.financialPeriod
  const other = period && period.id !== props.periodId ? ` · ${periodMonth(period.name)}` : ''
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

async function loadCandidates() {
  candidates.value = []
  if (linking.value || action.value === 'COMPARTMENT') {
    await errors.run(async () => {
      candidates.value = await store.candidates(props.importId, working.value!.id)
    })
  }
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

async function changeAction(value: string) {
  if (value === '' || value === action.value) {
    return
  }
  const saved = await errors.run(async () => {
    fill(
      await store.updateLine(props.importId, working.value!.id, { action: value as ImportAction }),
    )
  })
  if (saved) {
    changed.value = true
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
  const { action, link, wallet, compartment } = original.value!
  const reverted = await errors.run(() =>
    store.updateLine(props.importId, original.value!.id, {
      action,
      link: link ? { kind: link.kind, id: link.id } : undefined,
      wallet: wallet?.id,
      compartment: compartment?.id,
    }),
  )
  if (reverted) {
    emit('close', true)
  }
}

async function save() {
  await errors.run(async () => {
    const update = await store.updateLine(props.importId, working.value!.id, payload())
    emit('close', true, update)
  })
}
</script>

<template>
  <Dialog :open="line !== null" @update:open="dismiss()">
    <DialogContent v-if="working" class="sm:max-w-lg" data-slot="line-dialog">
      <form class="flex flex-col gap-4" novalidate @submit.prevent="save()">
        <DialogHeader>
          <DialogTitle class="pr-8">
            {{ $t('imports.draft.dialog.title') }}
            {{ formatDayMonth(parseLocalDate(working.postedOn), locale) }}
          </DialogTitle>
        </DialogHeader>
        <div class="bg-muted/40 grid gap-2 rounded-md border px-3 py-2.5" data-slot="line-file">
          <div class="flex items-start justify-between gap-3">
            <DialogDescription
              class="text-muted-foreground min-w-0 font-mono text-xs [overflow-wrap:anywhere]"
            >
              {{ working.description }}
            </DialogDescription>
            <ImportLineValue class="shrink-0" :value="working.value" bare />
          </div>
          <ImportLineBadges
            :line="working"
            :balance-error="balanceError"
            hide-installment
            memory-label
          />
        </div>
        <ServerErrorAlert :messages="errors.messages.value" />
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
                  isIncoming(working)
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
        <DialogFooter>
          <Button type="button" variant="outline" @mousedown.prevent @click="dismiss()">
            {{ $t('form.cancel') }}
          </Button>
          <Button type="submit" :disabled="store.loading || installmentsMissing">
            <Check />{{ $t('form.save') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
