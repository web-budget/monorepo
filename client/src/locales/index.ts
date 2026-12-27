import { createI18n } from 'vue-i18n'
import { catalogs, type MessageSchema } from './catalogs'
import { DEFAULT_LOCALE, type SupportedLocale } from './languages'

export type { MessageSchema } from './catalogs'

export { DEFAULT_LOCALE, SUPPORTED_LOCALES, type SupportedLocale } from './languages'

const numberFormats = {
  'en-US': {
    currency: { style: 'currency', currency: 'BRL', useGrouping: true, currencyDisplay: 'symbol' },
    decimal: { style: 'decimal', minimumFractionDigits: 2, maximumFractionDigits: 2 },
    percent: { style: 'percent', useGrouping: false },
  },
  'pt-BR': {
    currency: { style: 'currency', currency: 'BRL', useGrouping: true, currencyDisplay: 'symbol' },
    decimal: { style: 'decimal', minimumSignificantDigits: 2, maximumSignificantDigits: 2 },
    percent: { style: 'percent', useGrouping: false },
  },
} as const

const dateTimeFormat = {
  short: { year: 'numeric', month: 'numeric', day: 'numeric' },
  long: {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
  },
} as const

export const i18n = createI18n({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages: {} as Record<SupportedLocale, MessageSchema>,
  numberFormats,
  datetimeFormats: { 'pt-BR': dateTimeFormat, 'en-US': dateTimeFormat },
})

export function isLocaleLoaded(locale: SupportedLocale): boolean {
  return Object.keys(i18n.global.getLocaleMessage(locale)).length > 0
}

export async function loadLocale(locale: SupportedLocale): Promise<void> {
  if (isLocaleLoaded(locale)) {
    return
  }
  const catalog = await catalogs[locale]()
  i18n.global.setLocaleMessage(locale, catalog.default)
}

export default i18n
