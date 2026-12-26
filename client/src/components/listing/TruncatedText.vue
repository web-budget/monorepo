<script setup lang="ts">
const props = defineProps<{
  disabled?: boolean
  primary?: boolean
}>()

function showFullText(event: MouseEvent) {
  const element = event.currentTarget as HTMLElement
  element.title = element.textContent.replace(/\s+/g, ' ').trim()
}
</script>

<template>
  <slot v-if="props.disabled" />
  <span
    v-else
    :class="['contents md:grid md:grid-cols-1', props.primary ? 'md:min-w-36' : 'md:min-w-24']"
    data-slot="truncated-text"
  >
    <span class="contents md:block md:truncate" @mouseenter="showFullText">
      <slot />
    </span>
  </span>
</template>
