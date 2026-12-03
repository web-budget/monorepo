<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import type { MovementType } from '@/types'

defineProps<{ type: MovementType }>()
</script>

<template>
  <Badge :variant="type === 'INCOME' ? 'approved' : 'neutral'" data-slot="movement-type">
    {{ $t(`movement.type.${type}`) }}
  </Badge>
</template>
