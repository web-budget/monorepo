import { defineStore } from 'pinia'
import { ref } from 'vue'
import { usePending } from '@/composables/usePending'
import { authApi } from '@/api/auth'
import type { TrustedDeviceView } from '@/types'

export const useTrustedDevicesStore = defineStore('trustedDevices', () => {
  const devices = ref<TrustedDeviceView[]>([])
  const { loading, write, latest, discard } = usePending()
  const load = latest()

  async function findAll(): Promise<void> {
    await load(
      () => authApi.findTrustedDevices(),
      (found) => {
        devices.value = found
      },
    )
  }

  async function revoke(id: string): Promise<void> {
    await write(
      () => authApi.revokeTrustedDevice(id),
      () => {
        devices.value = devices.value.filter((device) => device.id !== id)
      },
    )
  }

  async function revokeAll(): Promise<void> {
    await write(
      () => authApi.revokeAllTrustedDevices(),
      () => {
        devices.value = []
      },
    )
  }

  function reset() {
    discard()
    devices.value = []
  }

  return { devices, loading, findAll, revoke, revokeAll, reset }
})
