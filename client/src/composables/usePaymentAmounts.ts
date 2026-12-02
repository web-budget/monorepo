import { watch } from 'vue'
import type { Ref } from 'vue'
import { fromCents, toCents } from '@/utils/money'
import { amountForDiscount, discountForAmount } from '@/utils/paymentAmounts'

type AmountField = 'amountToPay' | 'discount'

interface PaymentAmountsForm {
  values: { amountToPay?: unknown; discount?: unknown }
  errors: Ref<Partial<Record<string, string | undefined>>>
  setFieldValue: (name: AmountField, value: number, shouldValidate?: boolean) => void
}

export function usePaymentAmounts(
  form: PaymentAmountsForm,
  movementValue: () => number,
  active: () => boolean = () => true,
) {
  const programmaticCents: Record<AmountField, number | null> = {
    amountToPay: null,
    discount: null,
  }

  function syncField(name: AmountField, cents: number) {
    if (toCents(Number(form.values[name])) !== cents) {
      programmaticCents[name] = cents
      form.setFieldValue(name, fromCents(cents), form.errors.value[name] !== undefined)
    }
  }

  function editedByUser(name: AmountField, value: unknown) {
    const programmatic = programmaticCents[name] === toCents(Number(value))
    programmaticCents[name] = null
    return !programmatic
  }

  watch(
    () => form.values.amountToPay,
    (amountToPay) => {
      if (active() && editedByUser('amountToPay', amountToPay)) {
        const amountCents = toCents(typeof amountToPay === 'number' ? amountToPay : movementValue())
        syncField('discount', discountForAmount(toCents(movementValue()), amountCents))
      }
    },
  )

  watch(
    () => form.values.discount,
    (discountValue) => {
      if (active() && editedByUser('discount', discountValue)) {
        syncField(
          'amountToPay',
          amountForDiscount(toCents(movementValue()), toCents(Number(discountValue))),
        )
      }
    },
  )

  function resetAmounts() {
    syncField('amountToPay', toCents(movementValue()))
    syncField('discount', 0)
  }

  return { resetAmounts }
}
