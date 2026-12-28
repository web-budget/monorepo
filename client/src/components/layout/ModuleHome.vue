<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import { computed } from 'vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { groupItems } from '@/components/layout/menu'
import type { ModuleSectionDefinition } from '@/components/layout/sections'
import { Badge } from '@/components/ui/badge'

const props = withDefaults(
  defineProps<{
    section: ModuleSectionDefinition
    description: string
    counts: Record<string, number | string | null>
    attentions?: Record<string, string | null>
  }>(),
  { attentions: () => ({}) },
)

const groups = computed(() => groupItems(props.section.items))

function countOf(destination: string): number | string | null {
  return props.counts[destination] ?? null
}

function attentionOf(destination: string): string | null {
  return props.attentions[destination] ?? null
}
</script>

<template>
  <PageHeader :title="$t(section.label)" :description="$t(description)" />
  <div class="mt-11 grid gap-7">
    <section
      v-for="(group, index) in groups"
      :key="index"
      data-slot="module-group"
      class="grid gap-3"
    >
      <h2
        v-if="group.label"
        data-slot="module-group-title"
        class="text-muted-foreground text-xs font-medium tracking-[0.05em] uppercase"
      >
        {{ $t(group.label) }}
      </h2>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-4">
        <template v-for="item in group.items" :key="item.label">
          <RouterLink
            v-if="item.to"
            :to="item.to"
            data-slot="module-card"
            class="bg-card text-card-foreground hover:bg-accent/40 flex items-start gap-4 rounded-lg border p-5"
          >
            <span
              class="bg-accent text-accent-foreground grid size-10 place-content-center rounded-md"
            >
              <component :is="item.icon" class="size-5" />
            </span>
            <span class="grid min-w-0 flex-1 gap-1">
              <span
                class="flex flex-wrap items-center gap-2 text-base font-semibold"
                data-slot="module-card-title"
              >
                {{ $t(item.label) }}
                <Badge
                  v-if="attentionOf(item.to)"
                  variant="highlight"
                  data-slot="module-card-attention"
                >
                  {{ attentionOf(item.to) }}
                </Badge>
                <span
                  v-if="countOf(item.to) !== null"
                  class="text-muted-foreground ml-auto font-mono text-sm font-normal tabular-nums"
                  data-slot="module-card-count"
                >
                  {{ countOf(item.to) }}
                </span>
              </span>
              <span class="text-muted-foreground text-sm">{{ $t(item.description) }}</span>
            </span>
            <ChevronRight v-if="countOf(item.to) === null" class="text-muted-foreground" />
          </RouterLink>
          <div
            v-else
            aria-disabled="true"
            data-slot="module-card"
            class="bg-card text-card-foreground flex items-start gap-4 rounded-lg border p-5 opacity-60"
          >
            <span
              class="bg-accent text-accent-foreground grid size-10 place-content-center rounded-md"
            >
              <component :is="item.icon" class="size-5" />
            </span>
            <span class="grid min-w-0 flex-1 gap-1">
              <span class="flex flex-wrap items-center gap-2 text-base font-semibold">
                {{ $t(item.label) }}
                <Badge variant="neutral">{{ $t('layout.coming-soon') }}</Badge>
              </span>
              <span class="text-muted-foreground text-sm">{{ $t(item.description) }}</span>
            </span>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
