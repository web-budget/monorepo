<script setup lang="ts">
import type { PaginationEllipsisProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { MoreHorizontal } from 'lucide-vue-next'
import { reactiveOmit } from '@vueuse/core'
import { cn } from '@/lib/utils'
import { PaginationEllipsis } from 'reka-ui'

const props = withDefaults(
  defineProps<PaginationEllipsisProps & { class?: HTMLAttributes['class']; label?: string }>(),
  { label: 'More pages' },
)

const delegatedProps = reactiveOmit(props, 'class', 'label')
</script>

<template>
  <PaginationEllipsis
    data-slot="pagination-ellipsis"
    v-bind="delegatedProps"
    :class="cn('flex size-8 items-center justify-center', props.class)"
  >
    <slot>
      <MoreHorizontal class="size-4" />
      <span class="sr-only">{{ props.label }}</span>
    </slot>
  </PaginationEllipsis>
</template>
