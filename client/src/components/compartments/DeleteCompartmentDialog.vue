<script setup lang="ts">
import { ArrowUpFromLine, Trash2 } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import type { CompartmentView } from '@/types'

const props = defineProps<{
  compartment: CompartmentView | null
  walletName: string
  loading: boolean
  messages: string[]
}>()

const emit = defineEmits<{ close: []; confirm: []; withdrawAll: [] }>()

const { n, t } = useI18n()

const target = ref(props.compartment as CompartmentView)

watch(
  () => props.compartment,
  (value) => {
    if (value) {
      target.value = value
    }
  },
)

const hasBalance = computed(() => target.value.balance !== 0)
const amount = computed(() => n(target.value.balance, 'currency'))
const description = computed(() => {
  if (hasBalance.value) {
    return t('compartment.remove.balance-description')
  }
  const count = target.value.statementEntryCount
  return count > 0 ? t('compartment.remove.description', { count }, count) : props.walletName
})
</script>

<template>
  <ActionDialog
    v-if="target"
    :open="compartment !== null"
    :title="
      hasBalance
        ? $t('compartment.remove.balance-title', { name: target.name, amount })
        : $t('compartment.remove.title', { name: target.name })
    "
    :description="description"
    :description-hidden="!hasBalance && target.statementEntryCount === 0"
    :messages="messages"
    :cancel-label="hasBalance ? $t('compartment.remove.close') : undefined"
    :confirm-label="
      hasBalance ? $t('compartment.remove.withdraw-all') : $t('compartment.remove.confirm')
    "
    :confirm-icon="hasBalance ? ArrowUpFromLine : Trash2"
    :confirm-variant="hasBalance ? 'default' : 'destructive'"
    :loading="!hasBalance && loading"
    @close="emit('close')"
    @confirm="hasBalance ? emit('withdrawAll') : emit('confirm')"
  />
</template>
