<script setup lang="ts">
import { RotateCw } from 'lucide-vue-next'
import ListStateCompact from '@/components/listing/ListStateCompact.vue'
import { Button } from '@/components/ui/button'

defineProps<{ kind: 'empty' | 'error'; message: string }>()

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <ListStateCompact :message="message" :error="kind === 'error'" :data-state="kind">
    <Button
      v-if="kind === 'error'"
      type="button"
      variant="outline"
      size="sm"
      @click="emit('retry')"
    >
      <RotateCw />{{ $t('crud.list.error.retry') }}
    </Button>
    <slot v-else />
  </ListStateCompact>
</template>
