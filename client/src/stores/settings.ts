import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { settingsApi } from '@/api/settings'
import type { InstanceSettingsForm, InstanceSettingsView } from '@/types'

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<InstanceSettingsView | null>(null)
  const { loading, write, latest, discard } = usePending()
  const load = latest()

  function keep(found: InstanceSettingsView) {
    settings.value = found
  }

  function find() {
    return load(() => settingsApi.find(), keep)
  }

  function update(form: InstanceSettingsForm) {
    return write(() => settingsApi.update(form), keep)
  }

  function reset() {
    discard()
    settings.value = null
  }

  return { settings, loading, find, update, reset }
})
