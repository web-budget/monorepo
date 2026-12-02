<script setup lang="ts">
import { computed } from 'vue'
import { Badge } from '@/components/ui/badge'

const props = withDefaults(
  defineProps<{
    active?: boolean
    feminine?: boolean
    activeLabel?: string
    inactiveLabel?: string
  }>(),
  {
    active: false,
    feminine: false,
    activeLabel: undefined,
    inactiveLabel: undefined,
  },
)

const label = computed(() => {
  const prefix = props.feminine ? 'status.feminine' : 'status'
  const fallback = `${prefix}.${props.active ? 'active' : 'inactive'}`
  return (props.active ? props.activeLabel : props.inactiveLabel) ?? fallback
})
</script>

<template>
  <Badge variant="neutral" :class="{ 'opacity-70': !props.active }">{{ $t(label) }}</Badge>
</template>
