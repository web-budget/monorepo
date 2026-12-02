<script setup lang="ts">
import { CreditCard, Pencil, Trash2 } from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'

const emit = defineEmits<{ edit: []; invoices: []; remove: [] }>()
</script>

<template>
  <RowActionsMenu>
    <DropdownMenuItem @select="emit('edit')">
      <Pencil />{{ $t('crud.actions.edit') }}
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('invoices')">
      <CreditCard />{{ $t('card.actions.view-invoices') }}
    </DropdownMenuItem>
    <template #danger>
      <DropdownMenuItem variant="destructive" @select="emit('remove')">
        <Trash2 />{{ $t('crud.actions.remove') }}
      </DropdownMenuItem>
    </template>
  </RowActionsMenu>
</template>
