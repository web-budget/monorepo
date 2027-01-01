import { ApiError } from '@/api/client'
import type {
  ClassificationType,
  ImportAction,
  ImportCandidateKind,
  ImportCompartmentRejection,
  ImportLineView,
  ImportListView,
  ImportStatus,
  ImportTarget,
} from '@/types'
import { cardLabel } from '@/utils/invoices'

export const IMPORT_ERROR_CODES = [
  'invalid-ofx-file',
  'unsupported-ofx-type',
  'card-statement-on-wallet',
  'account-statement-on-card',
  'no-open-invoice',
  'financial-period-not-open',
  'import-processing-failed',
] as const

type DestinationSource = Pick<ImportListView, 'target' | 'card' | 'wallet'>

export function importErrorCode(code: string | undefined): string {
  return IMPORT_ERROR_CODES.find((known) => known === code) ?? 'import-processing-failed'
}

export function destinationName(source: DestinationSource): string {
  return source.card ? cardLabel(source.card) : (source.wallet?.name ?? '')
}

export function destinationValue(target: ImportTarget, id: string): string {
  return `${target === 'CARD' ? 'card' : 'wallet'}:${id}`
}

export function retryQuery(
  source: DestinationSource & { financialPeriod: { id: string }; error?: string },
): Record<string, string> {
  const period = source.financialPeriod.id
  if (source.error === 'card-statement-on-wallet') {
    return { card: '', period }
  }
  if (source.error === 'account-statement-on-card') {
    return { wallet: '', period }
  }
  return source.card
    ? { card: source.card.id, period }
    : { wallet: source.wallet?.id ?? '', period }
}

export function fileSize(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export const CARD_ACTIONS: ImportAction[] = [
  'CREATE',
  'LINK',
  'LAUNCH_RECURRING',
  'CREATE_RECURRING',
  'IGNORE',
]

export const WALLET_ACTIONS: ImportAction[] = [
  'CREATE',
  'LINK',
  'INVOICE_PAYMENT',
  'TRANSFER',
  'COMPARTMENT',
  'IGNORE',
]

export const LINKING_ACTIONS: ImportAction[] = ['LINK', 'INVOICE_PAYMENT', 'LAUNCH_RECURRING']

export function isIncoming(line: Pick<ImportLineView, 'value'>): boolean {
  return line.value > 0
}

export function classificationTypeOf(
  target: ImportTarget,
  line: Pick<ImportLineView, 'value'>,
): ClassificationType {
  return target === 'WALLET' && isIncoming(line) ? 'INCOME' : 'EXPENSE'
}

export function classificationTypesOf(target: ImportTarget): ClassificationType[] {
  return target === 'CARD' ? ['EXPENSE'] : ['INCOME', 'EXPENSE']
}

export function actionsOf(target: ImportTarget): ImportAction[] {
  return target === 'CARD' ? CARD_ACTIONS : WALLET_ACTIONS
}

export function missingKey(line: Pick<ImportLineView, 'action'>, reason: string): string {
  return reason === 'link' ? `link.${line.action}` : reason
}

export function fileDifference(line: Pick<ImportLineView, 'value' | 'link'>): number {
  return Math.abs(line.value) - (line.link?.value ?? 0)
}

export function timeOf(timestamp: string, locale: string): string {
  return new Date(timestamp).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
}

const CANDIDATE_ROUTES: Record<ImportCandidateKind, string> = {
  MOVEMENT: 'movements.detail',
  PURCHASE: 'purchases.detail',
  TRANSFER: 'transfers.detail',
  RECURRING: 'recurring-movements.detail',
  COMPARTMENT: 'balances.compartments.detail',
}

export function resultTarget(
  line: Pick<ImportLineView, 'action' | 'created' | 'link'>,
): { name: string; params: { id: string } } | null {
  const target =
    line.action === 'IGNORE'
      ? undefined
      : (line.created.find((candidate) => candidate.kind !== 'RECURRING') ??
        line.link ??
        line.created[0])
  return target ? { name: CANDIDATE_ROUTES[target.kind], params: { id: target.id } } : null
}

const COMPARTMENT_BALANCE_EXCEEDED = 'import-compartment-balance-exceeded'

export function rejectionsOf(error: unknown): ImportCompartmentRejection[] | null {
  if (!(error instanceof ApiError) || error.error !== COMPARTMENT_BALANCE_EXCEEDED) {
    return null
  }
  return (error.parameters?.lines ?? []) as ImportCompartmentRejection[]
}

export function compartmentTarget(
  line: Pick<ImportLineView, 'compartment' | 'compartmentMovement'>,
  walletId: string | undefined,
): {
  name: string
  params: { id: string; compartmentId: string }
  query: { movement: string }
} | null {
  return line.compartment && line.compartmentMovement && walletId
    ? {
        name: 'balances.compartments.detail',
        params: { id: walletId, compartmentId: line.compartment.id },
        query: { movement: line.compartmentMovement },
      }
    : null
}

export const IMPORT_STATUS_ORDER: ImportStatus[] = [
  'READY',
  'PROCESSING',
  'FAILED',
  'SAVED',
  'UNDONE',
]

const DEFAULT_IMPORT_STATUSES: ImportStatus[] = ['READY']

export function importStatusesOf(text: string): ImportStatus[] {
  if (text === '') {
    return DEFAULT_IMPORT_STATUSES
  }
  const tokens = text.split(',')
  return IMPORT_STATUS_ORDER.filter((status) => tokens.includes(status))
}

export function importStatusText(statuses: readonly string[]): string {
  const chosen = IMPORT_STATUS_ORDER.filter((status) => statuses.includes(status))
  if (chosen.length === 0) {
    return 'ALL'
  }
  return chosen.join(',') === DEFAULT_IMPORT_STATUSES.join(',') ? '' : chosen.join(',')
}

export function sanitizeImportStatus(text: string): string {
  const tokens = text.split(',')
  const chosen = IMPORT_STATUS_ORDER.filter((status) => tokens.includes(status))
  if (chosen.length > 0) {
    return importStatusText(chosen)
  }
  return tokens.includes('ALL') ? 'ALL' : ''
}

const REIMBURSEMENT_EXCEEDS_INVOICE = 'import-reimbursement-exceeds-invoice'

export interface ReimbursementRefusal {
  value: number
  invoiceAfterSave: number
}

export function reimbursementRefusalOf(error: unknown): ReimbursementRefusal | null {
  if (!(error instanceof ApiError) || error.error !== REIMBURSEMENT_EXCEEDS_INVOICE) {
    return null
  }
  return {
    value: Number(error.parameters?.value),
    invoiceAfterSave: Number(error.parameters?.invoiceAfterSave),
  }
}
