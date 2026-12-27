<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import { Ellipsis } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import RowActionsMenu from '@/components/listing/RowActionsMenu.vue'
import UserAvatar from '@/components/layout/UserAvatar.vue'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuLabel } from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { useDemoMode } from '@/composables/useDemoMode'
import type { UserView } from '@/types'
import { userActions, type UserActionId } from '@/utils/userActions'

const props = defineProps<{ user: UserView; own: boolean }>()

const { isProtectedAccount } = useDemoMode()

const emit = defineEmits<{
  edit: []
  approve: []
  block: []
  unblock: []
  resetPassword: []
  resetTotp: []
  remove: []
}>()

const compact = useMediaQuery('(max-width: 767px)')
const sheetOpen = ref(false)

const restricted = computed(() => props.own || isProtectedAccount(props.user.email))
const pending = computed(() => props.user.status === 'PENDING')
const actions = computed(() =>
  userActions(props.user, { own: props.own, restricted: restricted.value }),
)

function run(action: UserActionId) {
  ;(emit as (event: UserActionId) => void)(action)
}

function choose(action: UserActionId) {
  sheetOpen.value = false
  run(action)
}
</script>

<template>
  <div class="flex items-center justify-end gap-1">
    <Button
      v-if="pending && !compact"
      type="button"
      variant="outline"
      size="sm"
      data-slot="approve-shortcut"
      @click="choose('approve')"
    >
      {{ $t('users.approve.shortcut') }}
    </Button>
    <Sheet v-if="compact" v-model:open="sheetOpen">
      <SheetTrigger as-child>
        <Button variant="ghost" size="icon-sm" :aria-label="$t('crud.actions.more')">
          <Ellipsis />
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" class="gap-1 rounded-t-lg p-3 pb-5">
        <SheetHeader class="flex-row items-center gap-3 px-2 pt-4 pb-2">
          <UserAvatar :name="user.name" />
          <div class="grid min-w-0 gap-0.5 text-left">
            <SheetTitle class="truncate">{{ user.name }}</SheetTitle>
            <SheetDescription class="truncate text-xs">
              {{ own ? $t('users.own-account') : user.email }}
            </SheetDescription>
          </div>
        </SheetHeader>
        <Button
          v-for="action in actions"
          :key="action.id"
          type="button"
          variant="ghost"
          :class="[
            'h-10 justify-start',
            action.id === 'remove' && 'text-destructive hover:text-destructive',
          ]"
          :disabled="action.disabled"
          @click="choose(action.id)"
        >
          <component :is="action.icon" />{{ $t(action.label) }}
        </Button>
      </SheetContent>
    </Sheet>
    <RowActionsMenu v-else>
      <DropdownMenuLabel>
        {{ own ? $t('users.own-account') : user.name }}
      </DropdownMenuLabel>
      <DropdownMenuItem
        v-for="action in actions.filter(({ id }) => id !== 'remove')"
        :key="action.id"
        :disabled="action.disabled"
        @select="run(action.id)"
      >
        <component :is="action.icon" />{{ $t(action.label) }}
      </DropdownMenuItem>
      <template #danger>
        <DropdownMenuItem
          v-for="action in actions.filter(({ id }) => id === 'remove')"
          :key="action.id"
          :disabled="action.disabled"
          variant="destructive"
          @select="run(action.id)"
        >
          <component :is="action.icon" />{{ $t(action.label) }}
        </DropdownMenuItem>
      </template>
    </RowActionsMenu>
  </div>
</template>
