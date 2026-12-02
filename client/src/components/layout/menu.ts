import type { Component } from 'vue'

export interface MenuItemDefinition {
  label: string
  icon?: Component
  to?: string
  exact?: boolean
  visible?: boolean
  group?: string
}

export interface MenuGroup {
  label: string
  items: MenuItemDefinition[]
}

export interface MenuItemGroup<T extends MenuItemDefinition = MenuItemDefinition> {
  label: string | null
  items: T[]
}

export function groupItems<T extends MenuItemDefinition>(items: T[]): MenuItemGroup<T>[] {
  const groups: MenuItemGroup<T>[] = []
  for (const item of items) {
    const current = groups[groups.length - 1]
    if (item.group !== undefined || current === undefined) {
      groups.push({ label: item.group ?? null, items: [item] })
    } else {
      current.items.push(item)
    }
  }
  return groups
}
