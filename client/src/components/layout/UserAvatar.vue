<script setup lang="ts">
import { ref, watch } from 'vue'
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'
import { initials } from '@/utils/initials'

const props = defineProps<{ name?: string; photo?: string; class?: HTMLAttributes['class'] }>()

const loaded = ref(false)
const failed = ref(false)

watch(
  () => props.photo,
  () => {
    loaded.value = false
    failed.value = false
  },
)
</script>

<template>
  <span
    aria-hidden="true"
    :class="
      cn(
        'bg-secondary text-secondary-foreground relative inline-grid size-8 shrink-0 place-content-center overflow-hidden rounded-md font-mono text-xs font-medium',
        props.class,
      )
    "
  >
    {{ initials(props.name) }}
    <img
      v-if="props.photo && !failed"
      :src="props.photo"
      alt=""
      :class="cn('absolute inset-0 size-full object-cover', !loaded && 'opacity-0')"
      @load="loaded = true"
      @error="failed = true"
    />
  </span>
</template>
