<script setup lang="ts">
import { HandCoins, Pencil, Plus, X } from 'lucide-vue-next'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import CurrencyDisplay from '@/components/common/CurrencyDisplay.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { ImportReimbursement, ImportReimbursementState } from '@/types'

const props = withDefaults(
  defineProps<{
    reimbursement: ImportReimbursement | null
    editable?: boolean
    loading?: boolean
    refused?: boolean
    busy?: boolean
  }>(),
  { editable: false, loading: false, refused: false, busy: false },
)

defineEmits<{ inform: []; edit: []; remove: [] }>()

const STATE_VARIANTS = {
  OPEN: 'pending',
  PAID: 'approved',
  DELETED: 'neutral',
} as const satisfies Record<ImportReimbursementState, string>

const movementTarget = computed(() =>
  props.reimbursement?.movement
    ? { name: 'movements.detail', params: { id: props.reimbursement.movement.id } }
    : null,
)
</script>

<template>
  <Card
    class="flex flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-sm"
    :class="refused ? 'border-destructive/50 shadow-[inset_3px_0_0_var(--destructive)]' : undefined"
    data-slot="reimbursement"
  >
    <span class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <span class="flex items-center gap-2.5 font-medium">
        <HandCoins class="text-muted-foreground size-4" />{{ $t('imports.reimbursement.title') }}
      </span>
      <template v-if="reimbursement && !loading">
        <span class="grid min-w-0 gap-0.5 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-3">
          <RouterLink
            v-if="movementTarget"
            :to="movementTarget"
            class="font-medium underline underline-offset-2 [overflow-wrap:anywhere]"
            data-slot="reimbursement-name"
          >
            {{ reimbursement.name }}
          </RouterLink>
          <span v-else class="font-medium [overflow-wrap:anywhere]" data-slot="reimbursement-name">
            {{ reimbursement.name }}
          </span>
          <span
            class="text-muted-foreground [overflow-wrap:anywhere]"
            data-slot="reimbursement-destination"
          >
            {{ reimbursement.costCenter.name }} › {{ reimbursement.classification.name }}
          </span>
        </span>
      </template>
    </span>
    <span v-if="loading" class="flex items-center gap-3" data-slot="reimbursement-loading">
      <Skeleton class="h-4 w-64" />
      <Skeleton class="h-8 w-24" />
    </span>
    <Button
      v-else-if="editable && !reimbursement"
      type="button"
      variant="outline"
      size="sm"
      :disabled="busy"
      data-slot="reimbursement-inform"
      @click="$emit('inform')"
    >
      <Plus />{{ $t('imports.reimbursement.add') }}
    </Button>
    <span v-else-if="reimbursement" class="flex items-center gap-3">
      <Badge
        v-if="!editable && reimbursement.state"
        :variant="STATE_VARIANTS[reimbursement.state]"
        data-slot="reimbursement-state"
      >
        {{ $t(`imports.reimbursement.state.${reimbursement.state}`) }}
      </Badge>
      <CurrencyDisplay
        :value="reimbursement.value"
        tone="income"
        class="text-base font-semibold"
        data-slot="reimbursement-value"
      />
      <template v-if="editable">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          :disabled="busy"
          data-slot="reimbursement-edit"
          @click="$emit('edit')"
        >
          <Pencil />{{ $t('imports.reimbursement.edit') }}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="text-destructive hover:text-destructive"
          :disabled="busy"
          data-slot="reimbursement-remove"
          @click="$emit('remove')"
        >
          <X />{{ $t('imports.reimbursement.remove') }}
        </Button>
      </template>
    </span>
  </Card>
</template>
