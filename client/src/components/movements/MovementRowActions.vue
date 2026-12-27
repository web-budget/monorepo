<script setup lang="ts">
import { Banknote, CircleDollarSign, Eye, Pencil, Trash2, Undo2 } from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import type { MovementStatus, MovementType } from '@/types'

withDefaults(
  defineProps<{
    status: MovementStatus
    type: MovementType
    periodOpen: boolean
    editable?: boolean
    estimated?: boolean
  }>(),
  { editable: true, estimated: false },
)

const emit = defineEmits<{
  details: []
  pay: []
  informValue: []
  edit: []
  undo: []
  remove: []
}>()
</script>

<template>
  <RowActionsMenu>
    <DropdownMenuItem @select="emit('details')">
      <Eye />{{ $t('movement.actions.details') }}
    </DropdownMenuItem>
    <template v-if="status === 'OPEN'">
      <DropdownMenuItem @select="emit('pay')">
        <Banknote />{{
          $t(type === 'INCOME' ? 'movement.actions.receive' : 'movement.actions.pay')
        }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="estimated" @select="emit('informValue')">
        <CircleDollarSign />{{ $t('movement.actions.inform-value') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="editable" @select="emit('edit')">
        <Pencil />{{ $t('movement.actions.edit') }}
      </DropdownMenuItem>
    </template>
    <template v-else-if="periodOpen">
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="emit('undo')">
        <Undo2 />{{ $t('movement.actions.undo') }}
      </DropdownMenuItem>
    </template>
    <template v-if="status === 'OPEN'" #danger>
      <DropdownMenuItem variant="destructive" @select="emit('remove')">
        <Trash2 />{{ $t('movement.actions.remove') }}
      </DropdownMenuItem>
    </template>
  </RowActionsMenu>
</template>
