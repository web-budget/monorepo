<script setup lang="ts">
import { Eye, Pencil, Trash2, TrendingUp } from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { RecurringValueKind } from '@/types'

defineProps<{ valueKind: RecurringValueKind }>()

const emit = defineEmits<{ details: []; edit: []; readjust: []; remove: [] }>()
</script>

<template>
  <RowActionsMenu>
    <DropdownMenuItem @select="emit('details')">
      <Eye />{{ $t('recurrent-movement.actions.details') }}
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('edit')">
      <Pencil />{{ $t('recurrent-movement.actions.edit') }}
    </DropdownMenuItem>
    <DropdownMenuItem v-if="valueKind === 'FIXED'" @select="emit('readjust')">
      <TrendingUp />{{ $t('recurrent-movement.actions.readjust') }}
    </DropdownMenuItem>
    <template #danger>
      <DropdownMenuItem variant="destructive" @select="emit('remove')">
        <Trash2 />{{ $t('recurrent-movement.actions.remove') }}
      </DropdownMenuItem>
    </template>
  </RowActionsMenu>
</template>
