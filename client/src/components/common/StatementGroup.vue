<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <div
    class="grid gap-1.5 not-first-of-type:border-t not-first-of-type:border-dashed not-first-of-type:pt-2.5"
    data-slot="statement-group"
  >
    <p class="font-semibold">{{ title }}</p>
    <slot />
  </div>
</template>
