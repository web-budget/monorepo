<script setup lang="ts">
import ModuleHome from '@/components/layout/ModuleHome.vue'
import { registrationSection } from '@/components/layout/sections'
import { useModuleCounts } from '@/composables/useModuleCounts'
import { useCardsStore } from '@/stores/cards'
import { useClassificationsStore } from '@/stores/classifications'
import { useCostCentersStore } from '@/stores/costCenters'
import { useWalletsStore } from '@/stores/wallets'
import { totalCountOf } from '@/utils/statusCounts'

const wallets = useWalletsStore()
const cards = useCardsStore()
const classifications = useClassificationsStore()
const costCenters = useCostCentersStore()

const { counts } = useModuleCounts({
  '/registration/wallets': () => totalCountOf(wallets.counts()),
  '/registration/cards': () => totalCountOf(cards.counts()),
  '/registration/classifications': () => totalCountOf(classifications.counts()),
  '/registration/cost-centers': () => totalCountOf(costCenters.counts()),
})
</script>

<template>
  <ModuleHome
    :section="registrationSection"
    description="module-home.description.registration"
    :counts="counts"
  />
</template>
