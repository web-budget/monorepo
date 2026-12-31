<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  beside?: boolean
  disabled?: boolean
  primary?: boolean
}>()

const minimumWidth = computed(() => {
  if (props.beside) {
    return 'md:min-w-0 md:last:min-w-36'
  }
  return props.primary ? 'md:min-w-36' : 'md:min-w-24'
})

function showFullText(event: MouseEvent) {
  const element = event.currentTarget as HTMLElement
  element.title = element.textContent.replace(/\s+/g, ' ').trim()
}
</script>

<template>
  <slot v-if="props.disabled" />
  <span
    v-else
    :class="['contents md:grid md:grid-cols-1', minimumWidth]"
    data-slot="truncated-text"
  >
    <span class="contents md:block md:truncate" @mouseenter="showFullText">
      <slot />
    </span>
  </span>
</template>
