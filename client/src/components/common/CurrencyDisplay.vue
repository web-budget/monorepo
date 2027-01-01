<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatBare, toCents } from '@/utils/money'

const props = withDefaults(
  defineProps<{
    value: number | null
    zeroIfNull?: boolean
    bare?: boolean
    glued?: boolean
    tone?: 'income' | 'expense'
  }>(),
  { zeroIfNull: false, bare: false, glued: false },
)

const { n } = useI18n()

const amount = computed(() => props.value ?? (props.zeroIfNull ? 0 : null))

const negative = computed(() => toCents(Number(amount.value)) < 0)

const color = computed(() => (negative.value ? 'expense' : (props.tone ?? null)))

function plain(value: number) {
  return props.bare ? formatBare(n, value) : n(value, 'currency')
}

function format(value: number) {
  const unsigned = plain(Math.abs(value))
  if (!negative.value) return unsigned
  return `−${props.glued ? '' : ' '}${unsigned}`
}
</script>

<template>
  <span
    v-if="amount !== null"
    data-slot="currency"
    :data-direction="color ?? undefined"
    :class="[
      'font-mono whitespace-nowrap tabular-nums',
      color === 'income' && 'text-income',
      color === 'expense' && 'text-expense',
      negative && 'text-expense!',
    ]"
    >{{ format(amount) }}</span
  >
</template>
