<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ModuleHome from '@/components/layout/ModuleHome.vue'
import { configurationSection } from '@/components/layout/sections'
import { useModuleCounts } from '@/composables/useModuleCounts'
import { useMailSettingsStore } from '@/stores/mailSettings'
import { useUsersAdminStore } from '@/stores/usersAdmin'
import { safely } from '@/utils/safely'
import { totalCountOf } from '@/utils/statusCounts'

const MAIL = '/configuration/mail'

const { t } = useI18n()
const users = useUsersAdminStore()
const mail = useMailSettingsStore()

const mailSettings = safely(() => mail.find())

const { counts } = useModuleCounts<number | string>({
  '/configuration/users': () => totalCountOf(users.counts()),
  [MAIL]: async () => {
    const settings = await mailSettings
    if (settings === null || !settings.configured) {
      return null
    }
    return t(settings.enabled ? 'mail-settings.home.on' : 'mail-settings.home.off')
  },
})

const { counts: attentions } = useModuleCounts<string>({
  [MAIL]: async () => {
    const settings = await mailSettings
    return settings !== null && !settings.configured ? t('mail-settings.home.no-server') : null
  },
})
</script>

<template>
  <ModuleHome
    :section="configurationSection"
    description="module-home.description.configuration"
    :counts="counts"
    :attentions="attentions"
  />
</template>
