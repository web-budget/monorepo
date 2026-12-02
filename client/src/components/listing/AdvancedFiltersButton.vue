<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { SlidersHorizontal } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'

const props = defineProps<{ count: number }>()

const emit = defineEmits<{ open: [] }>()

const { t } = useI18n()
const compact = useMediaQuery('(max-width: 767px)')

const accessibleName = computed(() =>
  props.count > 0
    ? t('advanced-filters.applied', { count: props.count }, props.count)
    : t('advanced-filters.title'),
)
</script>

<template>
  <button
    v-if="compact"
    type="button"
    data-slot="advanced-filters-button"
    aria-haspopup="dialog"
    :aria-label="accessibleName"
    class="border-input bg-card hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-ring/40 relative inline-flex size-10 shrink-0 items-center justify-center rounded-md border outline-none focus-visible:ring-[3px]"
    @click="emit('open')"
  >
    <SlidersHorizontal class="text-muted-foreground size-4" />
    <span
      v-if="count > 0"
      data-slot="advanced-filters-count"
      class="bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 min-w-4.5 rounded-xs px-1.5 text-center font-mono text-[11.5px] leading-4.5"
    >
      {{ count }}
    </span>
  </button>
  <Button
    v-else
    type="button"
    variant="outline"
    data-slot="advanced-filters-button"
    aria-haspopup="dialog"
    :aria-label="accessibleName"
    class="h-10 shrink-0 gap-2"
    @click="emit('open')"
  >
    <SlidersHorizontal class="text-muted-foreground" />{{ $t('advanced-filters.title') }}
    <span
      v-if="count > 0"
      data-slot="advanced-filters-count"
      class="bg-primary text-primary-foreground min-w-4.5 rounded-xs px-1.5 text-center font-mono text-[11.5px] leading-4.5"
    >
      {{ count }}
    </span>
  </Button>
</template>
