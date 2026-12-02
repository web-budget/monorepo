<script setup lang="ts">
import { computed } from 'vue'
import MenuItem from '@/components/layout/MenuItem.vue'
import { groupItems, type MenuGroup, type MenuItemGroup } from '@/components/layout/menu'
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar'

const props = defineProps<{ items: MenuGroup[]; hideSectionLabel?: boolean }>()

const groups = computed<MenuItemGroup[]>(() =>
  props.items.flatMap((section) =>
    groupItems(section.items).map((group) => ({
      label: group.label ?? (props.hideSectionLabel ? null : section.label),
      items: group.items,
    })),
  ),
)
</script>

<template>
  <SidebarGroup
    v-for="(group, index) in groups"
    :key="index"
    :class="
      index > 0 &&
      'group-data-[collapsible=icon]:border-sidebar-border pt-0 group-data-[collapsible=icon]:border-t group-data-[collapsible=icon]:pt-2'
    "
  >
    <SidebarGroupLabel v-if="group.label">{{ $t(group.label) }}</SidebarGroupLabel>
    <SidebarGroupContent>
      <SidebarMenu>
        <MenuItem v-for="item in group.items" :key="item.label" :item="item" />
      </SidebarMenu>
    </SidebarGroupContent>
  </SidebarGroup>
</template>
