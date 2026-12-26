<script setup lang="ts">
/** Очередь на оплату — менеджеру и админу, справочники — только админу. */
import { ref } from 'vue'

import AdminLayout from '@/components/layout/AdminLayout.vue'
import AcademyHeader from '@/components/academy/AcademyHeader.vue'
import AcademyTabs from '@/components/academy/AcademyTabs.vue'
import CatalogPanel from '@/components/academy/CatalogPanel.vue'
import PendingPayments from '@/components/academy/PendingPayments.vue'
import { panel } from '@/components/academy/ui'
import type { SportKey } from '@/services/academy'
import { useAuthStore } from '@/stores/auth'

defineProps<{ sport: SportKey }>()

const auth = useAuthStore()

const TABS = [
  { value: 'pending' as const, label: 'Ожидают оплаты' },
  { value: 'types' as const, label: 'Типы абонементов' },
  { value: 'discounts' as const, label: 'Скидки' },
  { value: 'trainers' as const, label: 'Тренеры' },
]
const tab = ref<(typeof TABS)[number]['value']>('pending')
</script>

<template>
  <AdminLayout>
    <AcademyHeader
      :sport="sport"
      title="Абонементы"
      :subtitle="
        auth.isAcademyAdmin
          ? 'Приём оплат, цены, скидки и тренеры.'
          : 'Абонементы, по которым ещё не внесли оплату.'
      "
    />

    <AcademyTabs v-if="auth.isAcademyAdmin" v-model="tab" :options="TABS" label="Раздел" />

    <section :class="panel">
      <PendingPayments v-if="tab === 'pending'" :key="sport" :sport="sport" />
      <CatalogPanel v-else :key="`${sport}-${tab}`" :sport="sport" :kind="tab" />
    </section>
  </AdminLayout>
</template>
