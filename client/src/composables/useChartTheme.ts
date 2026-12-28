import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppearanceStore } from '@/stores/appearance'

export function useChartTheme<Name extends string>(tokens: Record<Name, string>) {
  const { locale } = useI18n()
  const appearance = useAppearanceStore()

  function readColors() {
    const styles = getComputedStyle(document.documentElement)
    return Object.fromEntries(
      Object.entries<string>(tokens).map(([name, token]) => [
        name,
        styles.getPropertyValue(token).trim(),
      ]),
    ) as Record<Name, string>
  }

  const colors = ref(readColors())

  watch(
    () => appearance.dark,
    async () => {
      await nextTick()
      colors.value = readColors()
    },
  )

  const integer = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }))

  return { colors, integer }
}
