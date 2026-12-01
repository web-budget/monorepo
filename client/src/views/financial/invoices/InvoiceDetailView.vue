<script setup lang="ts">
import InvoiceDetailContent from '@/views/financial/invoices/InvoiceDetailContent.vue'

defineProps<{ id: string }>()
</script>

<template>
  <InvoiceDetailContent :key="id" :id="id" />
</template>
