<script setup lang="ts">
import { ArrowLeft, Pencil, Trash2 } from 'lucide-vue-next'
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import PageContainer from '@/components/common/PageContainer.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import ServerErrorAlert from '@/components/forms/ServerErrorAlert.vue'
import StatusBadge from '@/components/listing/StatusBadge.vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

const props = withDefaults(
  defineProps<{
    title: string
    loaded: boolean
    back: RouteLocationRaw
    description?: string
    active?: boolean
    feminineStatus?: boolean
    messages: string[]
    readonly?: boolean
    hideEdit?: boolean
    editVariant?: 'default' | 'outline'
  }>(),
  { active: undefined, editVariant: 'default' },
)

const emit = defineEmits<{ edit: []; delete: [] }>()

const errors = computed(() => [...new Set(props.messages)])
</script>

<template>
  <PageContainer v-if="loaded">
    <PageHeader :title="title" :description="description">
      <template #badge>
        <slot name="badge">
          <StatusBadge v-if="active !== undefined" :active="active" :feminine="feminineStatus" />
        </slot>
      </template>
      <template v-if="!readonly || $slots['extra-actions']" #actions>
        <Button
          v-if="!readonly"
          type="button"
          variant="outline"
          class="text-destructive hover:text-destructive"
          @click="emit('delete')"
        >
          <Trash2 />{{ $t('crud.actions.remove') }}
        </Button>
        <slot name="middle-actions" />
        <Button
          v-if="!readonly && !hideEdit"
          type="button"
          :variant="props.editVariant"
          @click="emit('edit')"
        >
          <Pencil />{{ $t('crud.actions.edit') }}
        </Button>
        <slot name="extra-actions" />
      </template>
    </PageHeader>
    <ServerErrorAlert :messages="errors" />
    <slot name="notice" />
    <Card class="gap-0 py-0">
      <slot />
      <div
        v-if="$slots.footer"
        class="bg-muted flex flex-wrap items-center justify-end gap-2 rounded-b-lg px-5 py-3"
        data-slot="detail-footer"
      >
        <slot name="footer" />
      </div>
    </Card>
    <slot name="after" />
  </PageContainer>
  <PageContainer v-else-if="errors.length > 0">
    <ServerErrorAlert :messages="errors" />
    <Button as-child variant="outline" class="justify-self-start">
      <RouterLink :to="back"><ArrowLeft />{{ $t('form.back') }}</RouterLink>
    </Button>
  </PageContainer>
  <PageContainer v-else data-slot="detail-skeleton" aria-busy="true">
    <Skeleton class="h-8 w-56" />
    <Card class="gap-4 p-5">
      <Skeleton class="h-4 w-40" />
      <Skeleton class="h-4 w-full max-w-xl" />
      <Skeleton class="h-4 w-full max-w-md" />
    </Card>
  </PageContainer>
</template>
