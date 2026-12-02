<script setup lang="ts">
defineProps<{ title: string; description?: string; actionsClass?: string }>()
</script>

<template>
  <div class="flex flex-wrap items-start justify-between gap-4 max-md:gap-3">
    <div class="grid min-w-0 gap-1">
      <div class="flex min-w-0 items-center gap-2.5">
        <h1
          class="text-2xl leading-9 font-semibold tracking-tight break-words"
          data-slot="page-title"
        >
          {{ title }}
          <slot name="title-extra" />
        </h1>
        <slot name="badge" />
      </div>
      <p
        v-if="description || $slots.description"
        class="text-muted-foreground text-sm"
        data-slot="page-description"
      >
        <slot name="description">{{ description }}</slot>
      </p>
    </div>
    <div v-if="$slots.context || $slots.actions" class="flex flex-wrap gap-2 max-md:contents">
      <div
        v-if="$slots.context"
        class="min-w-0 max-md:order-last max-md:basis-full"
        data-slot="page-context"
      >
        <slot name="context" />
      </div>
      <div
        v-if="$slots.actions"
        :class="['flex flex-wrap gap-2', actionsClass]"
        data-slot="page-actions"
      >
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>
