import { watch } from 'vue'
import type { RouteLocationMatched, Router } from 'vue-router'
import i18n from '@/locales'

const APPLICATION_NAME = 'webBudget'

function metaKeys(matched: RouteLocationMatched[], field: 'title' | 'breadcrumb'): string[] {
  return matched.flatMap((record) => {
    const key = record.meta[field]
    return typeof key === 'string' ? [key] : []
  })
}

export function titleKeys(matched: RouteLocationMatched[]): string[] {
  const explicit = metaKeys(matched, 'title').pop()
  if (explicit !== undefined) {
    return [explicit]
  }
  const crumbs = [...new Set(metaKeys(matched, 'breadcrumb'))]
  return crumbs.length > 1 ? crumbs.slice(1) : crumbs
}

export function documentTitle(matched: RouteLocationMatched[]): string {
  const { t, te } = i18n.global
  const screen = titleKeys(matched)
    .filter((key) => te(key))
    .map((key) => t(key))
    .join(' › ')
  return screen ? `${screen} · ${APPLICATION_NAME}` : APPLICATION_NAME
}

export function installDocumentTitle(router: Router) {
  return watch(
    () => documentTitle(router.currentRoute.value.matched),
    (title) => {
      document.title = title
    },
    { immediate: true },
  )
}
