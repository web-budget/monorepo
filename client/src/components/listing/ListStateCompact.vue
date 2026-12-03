<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <div class="grid justify-items-center gap-2 px-5 py-8 text-center" role="status">
    <p class="text-muted-foreground max-w-md text-sm text-balance">{{ message }}</p>
    <slot />
  </div>
</template>
