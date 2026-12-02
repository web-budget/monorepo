<script setup lang="ts">
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  CheckCheck,
  ScrollText,
} from 'lucide-vue-next'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'

defineProps<{ name: string; active: boolean; compartmentCount: number }>()

const emit = defineEmits<{
  deposit: []
  withdraw: []
  reconcile: []
  statement: []
  transfer: []
}>()
</script>

<template>
  <RowActionsMenu :label="$t('balance.actions.more', { name })">
    <DropdownMenuItem :disabled="!active || compartmentCount === 0" @select="emit('deposit')">
      <ArrowDownToLine />{{ $t('balance.actions.deposit') }}
    </DropdownMenuItem>
    <DropdownMenuItem :disabled="!active || compartmentCount === 0" @select="emit('withdraw')">
      <ArrowUpFromLine />{{ $t('balance.actions.withdraw') }}
    </DropdownMenuItem>
    <DropdownMenuItem :disabled="!active" @select="emit('reconcile')">
      <CheckCheck />{{ $t('balance.actions.reconcile') }}
    </DropdownMenuItem>
    <DropdownMenuSeparator />
    <DropdownMenuItem @select="emit('statement')">
      <ScrollText />{{ $t('balance.actions.view-statement') }}
    </DropdownMenuItem>
    <DropdownMenuItem @select="emit('transfer')">
      <ArrowLeftRight />{{ $t('balance.actions.transfer') }}
    </DropdownMenuItem>
  </RowActionsMenu>
</template>
