<script setup lang="ts">
import { CloudOff } from 'lucide-vue-next'

defineProps<{ message: string; error?: boolean }>()
</script>

<template>
  <div
    class="grid justify-items-center gap-2 px-5 py-8 text-center"
    :role="error ? 'alert' : 'status'"
  >
    <CloudOff v-if="error" class="text-expense size-6" aria-hidden="true" />
    <p
      :class="[
        'max-w-md text-sm text-balance',
        error ? 'text-foreground font-medium' : 'text-muted-foreground',
      ]"
    >
      {{ message }}
    </p>
    <slot />
  </div>
</template>
