<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
</script>

<template>
  <Badge variant="outline" data-slot="estimated">{{ $t('movement.badge.estimated') }}</Badge>
</template>
