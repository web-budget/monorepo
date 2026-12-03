<script setup lang="ts">
import SectionCardHeader from '@/components/common/SectionCardHeader.vue'
import { Card } from '@/components/ui/card'

defineProps<{ title: string; description?: string; controls?: boolean }>()
</script>

<template>
  <Card class="gap-0 overflow-hidden py-0">
    <SectionCardHeader :title="title" :description="description" :controls="controls">
      <template v-if="$slots.title" #title>
        <slot name="title" />
      </template>
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
    </SectionCardHeader>
    <slot />
  </Card>
</template>
