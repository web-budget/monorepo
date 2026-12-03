<script setup lang="ts">
import { Info, Undo2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ActionDialog from '@/components/common/ActionDialog.vue'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Alert, AlertTitle } from '@/components/ui/alert'
import type { MovementView } from '@/types'

const props = defineProps<{ movement: MovementView | null; loading: boolean; messages: string[] }>()

const emit = defineEmits<{ close: []; confirm: [movement: MovementView] }>()

const { t } = useI18n()

const card = computed(() => props.movement?.payment?.card ?? null)
const wallet = computed(() => props.movement?.payment?.wallet ?? null)
const credit = computed(() => props.movement?.type !== 'INCOME')
const reversalValue = computed(() => props.movement?.payment?.valuePaid ?? 0)
</script>

<template>
  <ActionDialog
    :open="movement !== null"
    :title="t('movement.undo.title', { name: movement?.name })"
    :messages="messages"
    :confirm-label="t('movement.undo.confirm')"
    :confirm-icon="Undo2"
    confirm-variant="destructive"
    :loading="loading"
    @close="emit('close')"
    @confirm="emit('confirm', movement as MovementView)"
  >
    <template #description>
      <template v-if="card">
        {{ t('movement.undo.description-card', { card: card.name }) }}
      </template>
      <i18n-t v-else keypath="movement.undo.description-wallet" scope="global">
        <template #wallet>{{ wallet?.name }}</template>
        <template #reversal>
          <strong class="text-foreground font-semibold">{{
            t('movement.undo.reversal-word')
          }}</strong>
        </template>
      </i18n-t>
    </template>
    <Alert data-slot="reversal">
      <Info />
      <AlertTitle>
        <i18n-t keypath="movement.undo.reversal" scope="global">
          <template #amount>
            <CurrencyDisplay :value="reversalValue" :tone="credit ? 'income' : 'expense'" />
          </template>
        </i18n-t>
      </AlertTitle>
    </Alert>
  </ActionDialog>
</template>
