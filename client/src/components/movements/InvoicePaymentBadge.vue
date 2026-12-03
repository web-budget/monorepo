<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
</script>

<template>
  <Badge variant="outline" data-slot="invoice-payment">{{ $t('movement.badge.invoice') }}</Badge>
</template>
