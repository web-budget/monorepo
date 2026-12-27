import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { useNotification } from '@/composables/useNotification'
import i18n, { isLocaleLoaded, loadLocale } from '@/locales'
import {
  detectBrowserLocale,
  isSupportedLocale,
  LANGUAGE_LOCALES,
  LOCALE_LANGUAGES,
  SUPPORTED_LOCALES,
  type SupportedLocale,
} from '@/locales/languages'
import { useAuthStore } from '@/stores/auth'

const STORAGE_KEY = 'webbudget.language'

function readStoredLocale(): SupportedLocale | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isSupportedLocale(stored) ? stored : null
  } catch {
    return null
  }
}

function persist(locale: SupportedLocale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    return
  }
}

function browserLocale(): SupportedLocale {
  return detectBrowserLocale(navigator.languages ?? [navigator.language])
}

function notifyUnavailable() {
  useNotification().showError('error.connection-failure.title', 'error.connection-failure.details')
}

export const useLanguageStore = defineStore('language', () => {
  const auth = useAuthStore()
  const locale = ref<SupportedLocale>(readStoredLocale() ?? browserLocale())
  let requested = locale.value
  let latestSelection = 0

  function apply(next: SupportedLocale) {
    locale.value = next
    i18n.global.locale.value = next
    document.documentElement.lang = next
  }

  async function loadInitial() {
    const initial = locale.value
    try {
      await loadLocale(initial)
    } catch {
      const other = SUPPORTED_LOCALES.find((candidate) => candidate !== initial)!
      await loadLocale(other)
      if (requested === initial) {
        apply(other)
      }
    }
  }

  async function adopt(next: SupportedLocale) {
    requested = next
    if (!isLocaleLoaded(next)) {
      await loadLocale(next)
    }
    if (requested === next) {
      apply(next)
      persist(next)
    }
  }

  apply(locale.value)
  let pending = loadInitial()

  function ready(): Promise<void> {
    return pending
  }

  async function select(next: SupportedLocale): Promise<void> {
    const selection = ++latestSelection
    const signedIn = auth.isAuthenticated
    try {
      await loadLocale(next)
    } catch (error) {
      if (selection === latestSelection) {
        notifyUnavailable()
      }
      throw error
    }
    if (selection !== latestSelection || signedIn !== auth.isAuthenticated) {
      return
    }
    if (signedIn) {
      await auth.changeLanguage(LOCALE_LANGUAGES[next])
    }
    await adopt(next)
  }

  watch(
    () => auth.session?.language,
    (language) => {
      const profileLocale = language === undefined ? undefined : LANGUAGE_LOCALES[language]
      if (profileLocale !== undefined) {
        pending = adopt(profileLocale).catch(notifyUnavailable)
      }
    },
    { immediate: true, flush: 'sync' },
  )

  return { locale, ready, select }
})
