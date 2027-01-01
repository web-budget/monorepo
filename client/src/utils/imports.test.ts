import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import {
  classificationTypeOf,
  classificationTypesOf,
  destinationName,
  destinationValue,
  fileSize,
  importErrorCode,
  importStatusesOf,
  importStatusText,
  reimbursementRefusalOf,
  retryQuery,
  sanitizeImportStatus,
} from '@/utils/imports'

const card = { id: 'c-1', name: 'Visa Platinum', lastFourDigits: '4821' }
const wallet = { id: 'w-1', name: 'Conta corrente' }
const financialPeriod = { id: 'p-11' }

describe('imports utils', () => {
  it('keeps the known error codes and falls back to the generic one', () => {
    expect(importErrorCode('invalid-ofx-file')).toBe('invalid-ofx-file')
    expect(importErrorCode('something-else')).toBe('import-processing-failed')
    expect(importErrorCode(undefined)).toBe('import-processing-failed')
  })

  it('names the destination by the card with its last digits or by the wallet', () => {
    expect(destinationName({ target: 'CARD', card })).toBe('Visa Platinum ••4821')
    expect(destinationName({ target: 'WALLET', wallet })).toBe('Conta corrente')
    expect(destinationName({ target: 'WALLET' })).toBe('')
  })

  it('writes the destination for the filter in the URL', () => {
    expect(destinationValue('CARD', 'c-1')).toBe('card:c-1')
    expect(destinationValue('WALLET', 'w-1')).toBe('wallet:w-1')
  })

  it('opens the new import with the right kind of destination', () => {
    expect(
      retryQuery({ target: 'WALLET', wallet, financialPeriod, error: 'card-statement-on-wallet' }),
    ).toEqual({ card: '', period: 'p-11' })
    expect(
      retryQuery({ target: 'CARD', card, financialPeriod, error: 'account-statement-on-card' }),
    ).toEqual({ wallet: '', period: 'p-11' })
    expect(
      retryQuery({ target: 'CARD', card, financialPeriod, error: 'invalid-ofx-file' }),
    ).toEqual({ card: 'c-1', period: 'p-11' })
    expect(retryQuery({ target: 'WALLET', wallet, financialPeriod })).toEqual({
      wallet: 'w-1',
      period: 'p-11',
    })
    expect(retryQuery({ target: 'WALLET', financialPeriod })).toEqual({
      wallet: '',
      period: 'p-11',
    })
  })

  it('reads the statuses of the URL, where no status means the ready ones', () => {
    expect(importStatusesOf('')).toEqual(['READY'])
    expect(importStatusesOf('FAILED,READY')).toEqual(['READY', 'FAILED'])
    expect(importStatusesOf('SAVED')).toEqual(['SAVED'])
    expect(importStatusesOf('ALL')).toEqual([])
  })

  it('writes the statuses for the URL: nothing for the ready ones and ALL for none', () => {
    expect(importStatusText(['READY'])).toBe('')
    expect(importStatusText(['FAILED', 'READY'])).toBe('READY,FAILED')
    expect(importStatusText(['SAVED'])).toBe('SAVED')
    expect(importStatusText([])).toBe('ALL')
  })

  it('cleans the status of the URL, keeping the old single-status links working', () => {
    expect(sanitizeImportStatus('SAVED')).toBe('SAVED')
    expect(sanitizeImportStatus('READY')).toBe('')
    expect(sanitizeImportStatus('UNDONE,bogus,FAILED')).toBe('FAILED,UNDONE')
    expect(sanitizeImportStatus('ALL')).toBe('ALL')
    expect(sanitizeImportStatus('ALL,READY')).toBe('')
    expect(sanitizeImportStatus('bogus')).toBe('')
    expect(sanitizeImportStatus('')).toBe('')
  })

  it('writes the size of a file in KB, at least 1', () => {
    expect(fileSize(18432)).toBe('18 KB')
    expect(fileSize(10)).toBe('1 KB')
  })
})

describe('reimbursementRefusalOf', () => {
  it('reads the value and the invoice after saving from the refusal of the server', () => {
    const error = new ApiError(
      {
        error: 'import-reimbursement-exceeds-invoice',
        parameters: { value: 1386.4, invoiceAfterSave: 1204.15 },
      } as never,
      422,
    )

    expect(reimbursementRefusalOf(error)).toEqual({ value: 1386.4, invoiceAfterSave: 1204.15 })
  })

  it('answers nothing for another error or for something that is not an error of the server', () => {
    expect(
      reimbursementRefusalOf(new ApiError({ error: 'concurrent-update' } as never, 409)),
    ).toBeNull()
    expect(reimbursementRefusalOf(new Error('boom'))).toBeNull()
  })

  it('reads nothing but the numbers when the parameters are missing', () => {
    const refusal = reimbursementRefusalOf(
      new ApiError({ error: 'import-reimbursement-exceeds-invoice' } as never, 422),
    )

    expect(refusal).toEqual({ value: Number.NaN, invoiceAfterSave: Number.NaN })
  })
})

describe('classificationTypeOf', () => {
  it('classifies every card line as an expense, the credit included', () => {
    expect(classificationTypeOf('CARD', { value: -150 })).toBe('EXPENSE')
    expect(classificationTypeOf('CARD', { value: 100 })).toBe('EXPENSE')
  })

  it('classifies a wallet line by the direction of the money', () => {
    expect(classificationTypeOf('WALLET', { value: -150 })).toBe('EXPENSE')
    expect(classificationTypeOf('WALLET', { value: 100 })).toBe('INCOME')
  })
})

describe('classificationTypesOf', () => {
  it('accepts only expenses on a card and both types on a wallet', () => {
    expect(classificationTypesOf('CARD')).toEqual(['EXPENSE'])
    expect(classificationTypesOf('WALLET')).toEqual(['INCOME', 'EXPENSE'])
  })
})
