<script setup lang="ts">
import { Undo2 } from 'lucide-vue-next'
import { ref, watch } from 'vue'
import ActionDialog from '@/components/common/ActionDialog.vue'
import TransferStatement from '@/components/transfers/TransferStatement.vue'
import { useServerErrors } from '@/composables/useServerErrors'
import type { TransferView } from '@/types'

const props = defineProps<{
  transfer: TransferView | null
  loading: boolean
  messages: string[]
  balanceOf: (walletId: string) => Promise<number>
}>()

const emit = defineEmits<{ close: []; confirm: [transfer: TransferView] }>()

const balanceErrors = useServerErrors()
const balances = ref<{ from: number | null; to: number | null }>({ from: null, to: null })

watch(
  () => props.transfer,
  async (transfer) => {
    balances.value = { from: null, to: null }
    if (transfer) {
      await balanceErrors.run(async () => {
        const [from, to] = await Promise.all([
          props.balanceOf(transfer.toWallet.id),
          props.balanceOf(transfer.fromWallet.id),
        ])
        balances.value = { from, to }
      })
    }
  },
)
</script>

<template>
  <ActionDialog
    :open="transfer !== null"
    :title="$t('transfer.give-back.title')"
    :description="transfer ? `${transfer.fromWallet.name} → ${transfer.toWallet.name}` : undefined"
    description-hidden
    width="lg"
    :messages="[...messages, ...balanceErrors.messages.value]"
    :confirm-label="$t('transfer.give-back.confirm')"
    :confirm-icon="Undo2"
    :loading="loading"
    @close="emit('close')"
    @confirm="emit('confirm', transfer as TransferView)"
  >
    <TransferStatement
      v-if="transfer"
      :from="{ name: transfer.toWallet.name, balance: balances.from }"
      :to="{ name: transfer.fromWallet.name, balance: balances.to }"
      :value="transfer.value"
    />
  </ActionDialog>
</template>
