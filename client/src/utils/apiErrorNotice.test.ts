import { describe, expect, it } from 'vitest'
import { ApiError } from '@/api/client'
import i18n from '@/locales'
import type { MessageSchema } from '@/locales/catalogs'
import ptBR from '@/locales/pt_BR.json'
import type { ProblemDetail } from '@/types'
import { describeApiError } from './apiErrorNotice'

function apiError(status: number | null, problem: ProblemDetail | null = null): ApiError {
  return new ApiError(problem, status)
}

describe('describeApiError', () => {
  it('knows the messages with only the English catalog downloaded', () => {
    i18n.global.setLocaleMessage('pt-BR', {} as MessageSchema)
    i18n.global.locale.value = 'en-US'

    const notice = describeApiError(apiError(400, { error: 'data-integrity-violation' }))
    i18n.global.setLocaleMessage('pt-BR', ptBR)

    expect(notice?.details[0]?.key).toBe('error.bad-request.data-integrity-violation')
  })

  it('reports a connection failure when the server could not be reached', () => {
    expect(describeApiError(apiError(null))).toEqual({
      severity: 'error',
      title: { key: 'error.connection-failure.title' },
      details: [{ key: 'error.connection-failure.details' }],
    })
  })

  it.each([401, 403])('leaves %i to the navigation that handles it', (status) => {
    expect(describeApiError(apiError(status))).toBeNull()
  })

  it('reports a rejected CSRF token, which no navigation can fix', () => {
    expect(describeApiError(apiError(403, { error: 'invalid-csrf-token' }))).toEqual({
      severity: 'error',
      title: { key: 'error.invalid-csrf-token.title' },
      details: [{ key: 'error.invalid-csrf-token.details' }],
    })
  })

  it('warns that the action is unavailable in the demonstration', () => {
    expect(describeApiError(apiError(403, { error: 'demo_mode' }))).toEqual({
      severity: 'warn',
      title: { key: 'error.demo-mode.title' },
      details: [{ key: 'error.demo-mode.details' }],
    })
  })

  it.each([500, 503])('reports a server failure on %i', (status) => {
    expect(describeApiError(apiError(status))).toEqual({
      severity: 'error',
      title: { key: 'error.server-error.detail' },
      details: [{ key: 'error.server-error.description' }],
    })
  })

  it('warns that the server is busy, in both languages', () => {
    const notice = describeApiError(apiError(503, { error: 'server_busy' }))!

    expect(notice.severity).toBe('warn')
    const texts = (locale: 'pt-BR' | 'en-US') =>
      [notice.title, ...notice.details].map(({ key }) => i18n.global.t(key, {}, { locale }))
    expect(texts('pt-BR')).toEqual([
      'Servidor ocupado',
      'Muitos acessos ao mesmo tempo. Tente de novo em instantes.',
    ])
    expect(texts('en-US')).toEqual([
      'Server busy',
      'Too many requests at the same time. Try again in a moment.',
    ])
  })

  it('warns about a bad request using its error code and parameters', () => {
    const notice = describeApiError(
      apiError(400, { error: 'invalid-invoice-payment-day', parameters: { 'payment-day': 31 } }),
    )

    expect(notice).toEqual({
      severity: 'warn',
      title: { key: 'error.bad-request.title' },
      details: [
        { key: 'error.bad-request.invalid-invoice-payment-day', params: { 'payment-day': 31 } },
      ],
    })
  })

  it.each([
    [
      'account_without_password',
      'A conta entra com o Google e não tem senha para redefinir',
      'The account signs in with Google and has no password to reset',
      undefined,
    ],
    [
      'invalid-parent-cost-center',
      'O centro de custo pai não pode ser o próprio centro nem um que esteja abaixo dele',
      'The parent cost center cannot be the cost center itself or one below it',
      'parentCostCenter',
    ],
    [
      'invalid-installments',
      'Confira as parcelas: a atual não pode passar do total, que vai até 600 e não pode ser menor que as já lançadas',
      'Check the installments: the current one cannot be past the total, which goes up to 600 and cannot be lower than the ones already launched',
      'installments',
    ],
    [
      'main-admin-cannot-be-deleted',
      'A conta do administrador principal não pode ser excluída',
      'The main administrator account cannot be deleted',
      undefined,
    ],
  ])('explains %s in both languages', (code, portuguese, english, field) => {
    const detail = describeApiError(apiError(400, { error: code }))!.details[0]!

    expect(detail.field).toBe(field)
    expect(i18n.global.t(detail.key, {}, { locale: 'pt-BR' })).toBe(portuguese)
    expect(i18n.global.t(detail.key, {}, { locale: 'en-US' })).toBe(english)
  })

  it.each([
    ['with the code of the server', { error: 'file-too-large' }],
    ['without a body it understands, as a proxy answers', null],
  ])('says the file is too large on a 413 %s', (_, problem) => {
    const notice = describeApiError(apiError(413, problem))!

    expect(notice.severity).toBe('warn')
    expect(i18n.global.t(notice.title.key, {}, { locale: 'pt-BR' })).toBe('Arquivo grande demais')
    expect(i18n.global.t(notice.details[0]!.key, {}, { locale: 'pt-BR' })).toBe(
      'O arquivo passa do limite de envio. Envie um arquivo menor.',
    )
    expect(i18n.global.t(notice.title.key, {}, { locale: 'en-US' })).toBe('File too large')
    expect(i18n.global.t(notice.details[0]!.key, {}, { locale: 'en-US' })).toBe(
      'The file is over the upload limit. Send a smaller file.',
    )
  })

  it('names the taken compartment from the parameters of the conflict', () => {
    const detail = describeApiError(
      apiError(409, {
        error: 'duplicated-compartment-name',
        parameters: { 'compartment.name': 'Reserva' },
      }),
    )!.details[0]!

    expect(i18n.global.t(detail.key, detail.params!, { locale: 'pt-BR' })).toBe(
      'Já existe um cofrinho com o nome "Reserva" nesta carteira',
    )
    expect(i18n.global.t(detail.key, detail.params!, { locale: 'en-US' })).toContain('Reserva')
  })

  it('passes no parameters when the bad request has none', () => {
    const notice = describeApiError(apiError(400, { error: 'start-date-after-end-date' }))

    expect(notice?.details).toEqual([
      { key: 'error.bad-request.start-date-after-end-date', params: {} },
    ])
  })

  it('reports a data integrity violation as an error', () => {
    expect(describeApiError(apiError(400, { error: 'data-integrity-violation' }))?.severity).toBe(
      'error',
    )
  })

  it('reports a duplicated record as an error with its own message', () => {
    expect(describeApiError(apiError(409, { error: 'duplicated-record' }))).toEqual({
      severity: 'error',
      title: { key: 'error.conflict.title' },
      details: [{ key: 'error.conflict.duplicated-record' }],
    })
  })

  it('falls back to the unknown detail on a bad request without a code', () => {
    expect(describeApiError(apiError(400))?.details).toEqual([{ key: 'error.unknown.details' }])
  })

  it.each(['some-new-server-code', 'title.nested', ''])(
    'never shows the raw key for the unknown code "%s"',
    (code) => {
      const notice = describeApiError(apiError(400, { error: code, parameters: { a: 1 } }))

      expect(notice?.details).toEqual([{ key: 'error.unknown.details' }])
    },
  )

  it('does not take a message group for a message', () => {
    expect(describeApiError(apiError(400, { error: '../conflict' }))?.details).toEqual([
      { key: 'error.unknown.details' },
    ])
  })

  it('warns about a missing resource', () => {
    expect(describeApiError(apiError(404))).toEqual({
      severity: 'warn',
      title: { key: 'error.not-found.detail' },
      details: [{ key: 'error.not-found.description' }],
    })
  })

  it('lists one message per conflicting field', () => {
    const notice = describeApiError(
      apiError(409, { parameters: { 'wallet.name': 'Main', 'wallet.number': '123' } }),
    )

    expect(notice).toEqual({
      severity: 'warn',
      title: { key: 'error.conflict.title' },
      details: [
        { key: 'error.conflict.wallet.name', params: { value: 'Main' }, field: 'name' },
        { key: 'error.conflict.wallet.number', params: { value: '123' }, field: 'number' },
      ],
    })
  })

  it('explains in both languages a record changed while the screen was open', () => {
    const notice = describeApiError(apiError(409, { error: 'concurrent-update' }))!
    const key = notice.details[0]!.key

    expect(notice).toEqual({
      severity: 'warn',
      title: { key: 'error.conflict.title' },
      details: [{ key: 'error.conflict.concurrent-update' }],
    })
    expect(i18n.global.t(key, {}, { locale: 'pt-BR' })).toBe(
      'O registro foi alterado enquanto a tela estava aberta. Recarregue a página e tente de novo.',
    )
    expect(i18n.global.t(key, {}, { locale: 'en-US' })).toBe(
      'The record was changed while the screen was open. Reload the page and try again.',
    )
  })

  it('explains a user whose status changed meanwhile, whatever the parameters say', () => {
    const notice = describeApiError(
      apiError(409, {
        error: 'invalid-user-status-transition',
        parameters: { status: 'BLOCKED', expected: 'APPROVED' },
      }),
    )

    expect(notice).toEqual({
      severity: 'warn',
      title: { key: 'error.conflict.title' },
      details: [{ key: 'error.conflict.invalid-user-status-transition' }],
    })
  })

  it('explains a domain conflict that has its own message', () => {
    const notice = describeApiError(
      apiError(409, { error: 'transfer-already-returned', parameters: { transfer: 't-1' } }),
    )

    expect(notice?.details).toEqual([{ key: 'error.conflict.transfer-already-returned' }])
  })

  it('ignores a domain conflict code without message and reads the fields', () => {
    const notice = describeApiError(
      apiError(409, { error: 'unknown-code', parameters: { 'wallet.name': 'Main' } }),
    )

    expect(notice?.details).toEqual([
      { key: 'error.conflict.wallet.name', params: { value: 'Main' }, field: 'name' },
    ])
  })

  it('drops conflicting fields that have no message', () => {
    const notice = describeApiError(
      apiError(409, { parameters: { 'wallet.name': 'Main', 'wallet.color': 'blue' } }),
    )

    expect(notice?.details).toEqual([
      { key: 'error.conflict.wallet.name', params: { value: 'Main' }, field: 'name' },
    ])
  })

  it('falls back to the unknown detail when no conflicting field has a message', () => {
    expect(
      describeApiError(apiError(409, { parameters: { 'wallet.color': 'blue', wallet: 'x' } }))
        ?.details,
    ).toEqual([{ key: 'error.unknown.details' }])
  })

  it('falls back to the unknown detail on a conflict without parameters', () => {
    expect(describeApiError(apiError(409))?.details).toEqual([{ key: 'error.unknown.details' }])
  })

  it('names the refunds that leave nothing in the invoice', () => {
    expect(
      describeApiError(apiError(422, { error: 'import-credits-exceed-invoice' }))?.details,
    ).toEqual([{ key: 'error.unprocessable-entity.import-credits-exceed-invoice' }])
  })

  it('warns about an unprocessable entity', () => {
    expect(describeApiError(apiError(422))).toEqual({
      severity: 'warn',
      title: { key: 'error.unprocessable-entity.title' },
      details: [{ key: 'error.unprocessable-entity.details' }],
    })
  })

  it('reports any other status as unknown', () => {
    expect(describeApiError(apiError(418))).toEqual({
      severity: 'error',
      title: { key: 'error.unknown.title' },
      details: [{ key: 'error.unknown.details' }],
    })
  })

  it('reports an error that is not an ApiError as unknown', () => {
    expect(describeApiError(new TypeError('boom'))?.title).toEqual({ key: 'error.unknown.title' })
  })
})
