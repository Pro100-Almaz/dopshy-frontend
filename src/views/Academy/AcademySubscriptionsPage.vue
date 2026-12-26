<script setup lang="ts">
/** Рабочее место админа академии: оплаты на подтверждение, справочники, права. */
import { ref } from 'vue'

import AdminLayout from '@/components/layout/AdminLayout.vue'
import AcademyHeader from '@/components/academy/AcademyHeader.vue'
import AcademyTabs from '@/components/academy/AcademyTabs.vue'
import CatalogPanel from '@/components/academy/CatalogPanel.vue'
import ManagerPermissions from '@/components/academy/ManagerPermissions.vue'
import PendingPayments from '@/components/academy/PendingPayments.vue'
import { panel } from '@/components/academy/ui'
import type { SportKey } from '@/services/academy'

defineProps<{ sport: SportKey }>()

const TABS = [
  { value: 'pending' as const, label: 'Ожидают оплаты' },
  { value: 'types' as const, label: 'Типы абонементов' },
  { value: 'discounts' as const, label: 'Скидки' },
  { value: 'trainers' as const, label: 'Тренеры' },
  { value: 'managers' as const, label: 'Права менеджеров' },
]
const tab = ref<(typeof TABS)[number]['value']>('pending')
</script>

<template>
  <AdminLayout>
    <AcademyHeader
      :sport="sport"
      title="Абонементы"
      subtitle="Подтверждение оплат, цены, скидки, тренеры и права менеджеров."
    />

    <AcademyTabs v-model="tab" :options="TABS" label="Раздел" />

    <section :class="panel">
      <PendingPayments v-if="tab === 'pending'" :key="sport" :sport="sport" />
      <ManagerPermissions v-else-if="tab === 'managers'" />
      <CatalogPanel v-else :key="`${sport}-${tab}`" :sport="sport" :kind="tab" />
    </section>
  </AdminLayout>
</template>
