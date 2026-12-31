<script setup lang="ts">
import TruncatedText from '@/components/listing/TruncatedText.vue'
</script>

<template>
  <span
    class="md:flex md:flex-nowrap md:items-center md:has-[>[data-slot=truncated-text]+*]:min-w-56"
  >
    <slot name="before" />
    <TruncatedText beside>
      <slot name="name" />
    </TruncatedText>
    <slot />
  </span>
</template>
