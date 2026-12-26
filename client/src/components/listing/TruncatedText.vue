<script setup lang="ts">
const props = defineProps<{
  disabled?: boolean
}>()

function showFullText(event: MouseEvent) {
  const element = event.currentTarget as HTMLElement
  element.title = element.textContent.replace(/\s+/g, ' ').trim()
}
</script>

<template>
  <slot v-if="props.disabled" />
  <span v-else class="md:grid md:min-w-24 md:grid-cols-1" data-slot="truncated-text">
    <span class="md:truncate" @mouseenter="showFullText">
      <slot />
    </span>
  </span>
</template>
