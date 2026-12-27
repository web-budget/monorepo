<script setup lang="ts">
import { CloudOff } from 'lucide-vue-next'
import type { Component } from 'vue'

defineProps<{ message: string; error?: boolean; title?: string; icon?: Component }>()
</script>

<template>
  <div
    :class="['grid justify-items-center gap-2 text-center', title ? 'px-6 py-12' : 'px-5 py-8']"
    :role="error ? 'alert' : 'status'"
  >
    <CloudOff v-if="error" class="text-expense size-6" aria-hidden="true" />
    <component
      :is="icon"
      v-else-if="icon"
      class="text-muted-foreground size-6"
      aria-hidden="true"
    />
    <p v-if="title" class="font-medium">{{ title }}</p>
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
