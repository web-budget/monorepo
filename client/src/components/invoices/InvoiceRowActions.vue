<script setup lang="ts">
import { Eye, FileUp, Lock, Plus } from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'

defineProps<{ open: boolean; closable: boolean }>()

const emit = defineEmits<{ details: []; purchase: []; import: []; close: [] }>()
</script>

<template>
  <RowActionsMenu>
    <DropdownMenuItem @select="emit('details')">
      <Eye />{{ $t('credit-card-invoice.actions.open') }}
    </DropdownMenuItem>
    <template v-if="open">
      <DropdownMenuItem @select="emit('purchase')">
        <Plus />{{ $t('credit-card-invoice.actions.new-purchase') }}
      </DropdownMenuItem>
      <DropdownMenuItem @select="emit('import')">
        <FileUp />{{ $t('credit-card-invoice.actions.import') }}
      </DropdownMenuItem>
      <DropdownMenuItem v-if="closable" @select="emit('close')">
        <Lock />{{ $t('credit-card-invoice.actions.close') }}
      </DropdownMenuItem>
    </template>
  </RowActionsMenu>
</template>
