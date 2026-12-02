<script setup lang="ts">
import { Pencil, Trash2 } from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'

const emit = defineEmits<{ onEdit: []; onDelete: [] }>()
</script>

<template>
  <RowActionsMenu>
    <DropdownMenuItem @select="emit('onEdit')">
      <Pencil />{{ $t('crud.actions.edit') }}
    </DropdownMenuItem>
    <template #danger>
      <DropdownMenuItem variant="destructive" @select="emit('onDelete')">
        <Trash2 />{{ $t('crud.actions.remove') }}
      </DropdownMenuItem>
    </template>
  </RowActionsMenu>
</template>
