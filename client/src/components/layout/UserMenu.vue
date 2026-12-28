<script setup lang="ts">
import { ChevronDown, LogOut, UserRound } from 'lucide-vue-next'
import ThemeSwitch from '@/components/layout/ThemeSwitch.vue'
import UserAvatar from '@/components/layout/UserAvatar.vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAccountDialog } from '@/composables/useAccountDialog'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const accountDialog = useAccountDialog()
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button variant="ghost" class="h-9 gap-2 px-1 lg:pr-2" :aria-label="$t('layout.user-menu')">
        <UserAvatar :name="auth.session?.name" :photo="auth.avatarUrl" />
        <span class="max-w-40 truncate font-medium max-lg:hidden">{{ auth.session?.name }}</span>
        <ChevronDown class="max-lg:hidden" />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-72">
      <DropdownMenuLabel class="flex items-center gap-3 font-normal">
        <UserAvatar :name="auth.session?.name" :photo="auth.avatarUrl" class="size-9" />
        <div class="grid min-w-0">
          <span class="truncate font-medium">{{ auth.session?.name }}</span>
          <span class="text-muted-foreground truncate text-xs">{{ auth.session?.email }}</span>
        </div>
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="accountDialog.show('profile')">
        <UserRound />
        {{ $t('layout.account') }}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuLabel class="text-muted-foreground text-xs font-medium">
        {{ $t('layout.theme') }}
      </DropdownMenuLabel>
      <div class="px-1 pb-1.5">
        <ThemeSwitch in-menu />
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="auth.logout()">
        <LogOut />
        {{ $t('layout.logout') }}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
