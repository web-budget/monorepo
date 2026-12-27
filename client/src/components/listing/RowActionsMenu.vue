<script setup lang="ts">
import { Ellipsis } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

defineProps<{ label?: string; contentClass?: string }>()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" size="icon-sm" :aria-label="label ?? $t('crud.actions.more')">
        <Ellipsis />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" :class="cn('min-w-44', contentClass)">
      <slot />
      <template v-if="$slots.danger">
        <DropdownMenuSeparator />
        <slot name="danger" />
      </template>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
