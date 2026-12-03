<script setup lang="ts">
import { Badge } from '@/components/ui/badge'

defineProps<{ installment: number; installments: number }>()
</script>

<template>
  <Badge variant="outline" data-slot="installment">
    <slot />{{ installment }}/{{ installments }}
  </Badge>
</template>
