<script setup lang="ts">
import { Coins } from 'lucide-vue-next'
import { storeToRefs } from 'pinia'
import DetailCard from '@/components/common/DetailCard.vue'
import DetailField from '@/components/common/DetailField.vue'
import DetailSection from '@/components/common/DetailSection.vue'
import { Button } from '@/components/ui/button'
import { useCrudDetail } from '@/composables/useCrudDetail'
import { useAuthStore } from '@/stores/auth'
import { useWalletsStore } from '@/stores/wallets'
import { typeKey } from '@/utils/typeLabels'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const store = useWalletsStore()
const { wallet } = storeToRefs(store)

const { messages, changeToUpdate, remove } = useCrudDetail({
  routeName: 'wallets',
  entity: 'wallet',
  id: () => props.id,
  name: () => wallet.value?.name,
  findOne: store.findOne,
  remove: store.remove,
})
</script>

<template>
  <DetailCard
    :title="wallet?.name ?? $t('wallet.form.detailing')"
    :loaded="Boolean(wallet)"
    :back="{ name: 'wallets' }"
    :active="wallet?.active"
    feminine-status
    :messages="messages"
    @edit="changeToUpdate"
    @delete="remove"
  >
    <template v-if="wallet && auth.hasRole('FINANCIAL')" #footer>
      <Button as-child variant="outline">
        <RouterLink :to="{ name: 'balances.detail', params: { id: wallet.id } }">
          <Coins />{{ $t('wallet.actions.view-balance') }}
        </RouterLink>
      </Button>
    </template>
    <template v-if="wallet">
      <DetailSection :title="$t('wallet.sections.identification')">
        <DetailField :label="$t('wallet.form.name')" :value="wallet.name" />
        <DetailField :label="$t('wallet.form.type')" :value="$t(typeKey('wallet', wallet.type))" />
      </DetailSection>
      <DetailSection
        v-if="wallet.type !== 'PERSONAL'"
        :title="$t('wallet.sections.bank')"
        columns="md:grid-cols-3"
      >
        <DetailField :label="$t('wallet.form.bank')" :value="wallet.bank" />
        <DetailField :label="$t('wallet.form.agency')" :value="wallet.agency" mono />
        <DetailField :label="$t('wallet.form.number')" :value="wallet.number" mono />
      </DetailSection>
    </template>
  </DetailCard>
</template>
