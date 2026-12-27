import type { SupportedLocale } from './languages'
import type ptBR from './pt_BR.json'

export type MessageSchema = typeof ptBR

export const catalogs: Record<SupportedLocale, () => Promise<{ default: MessageSchema }>> = {
  'pt-BR': () => import('./pt_BR.json'),
  'en-US': () => import('./en_US.json'),
}
