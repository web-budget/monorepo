import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { mailSettingsApi } from '@/api/mailSettings'
import type { MailSettingsForm, MailSettingsView } from '@/types'

export const useMailSettingsStore = defineStore('mailSettings', () => {
  const settings = ref<MailSettingsView | null>(null)
  const { loading, write, latest, discard } = usePending()
  const load = latest()

  function keep(found: MailSettingsView) {
    settings.value = found
  }

  function find() {
    return load(() => mailSettingsApi.find(), keep)
  }

  function update(form: MailSettingsForm) {
    return write(() => mailSettingsApi.update(form), keep)
  }

  function updateEnabled(enabled: boolean) {
    return write(() => mailSettingsApi.updateEnabled(enabled), keep)
  }

  function reset() {
    discard()
    settings.value = null
  }

  return { settings, loading, find, update, updateEnabled, reset }
})
