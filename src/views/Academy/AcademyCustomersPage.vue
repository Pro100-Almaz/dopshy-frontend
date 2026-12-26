<script setup lang="ts">
/** Клиентская база академии: родители с детьми и контакты WhatsApp-бота. */
import { computed, ref } from 'vue'

import AcademyClients from '@/components/academy/AcademyClients.vue'
import AcademyHeader from '@/components/academy/AcademyHeader.vue'
import AcademyTabs from '@/components/academy/AcademyTabs.vue'
import AdminLayout from '@/components/layout/AdminLayout.vue'
import CustomersPage from '@/views/Pages/CustomersPage.vue'
import type { BotType } from '@/services/customer'
import type { SportKey } from '@/services/academy'

const props = defineProps<{ sport: SportKey }>()

const botType = computed<BotType>(() =>
  props.sport === 'boxing' ? 'boxing_academy' : 'football_academy',
)

const TABS = [
  { value: 'parents' as const, label: 'Родители и дети' },
  { value: 'contacts' as const, label: 'Контакты WhatsApp' },
]
const tab = ref<'parents' | 'contacts'>('parents')
</script>

<template>
  <!-- У CustomersPage свой AdminLayout, поэтому ветки разведены целиком. -->
  <CustomersPage v-if="tab === 'contacts'" :bot-type="botType">
    <template #header>
      <AcademyHeader
        :sport="sport"
        title="Клиентская база"
        subtitle="Контакты WhatsApp-бота выбранного направления академии."
      />
      <AcademyTabs v-model="tab" :options="TABS" label="Раздел клиентской базы" />
    </template>
  </CustomersPage>
  <AdminLayout v-else>
    <AcademyHeader
      :sport="sport"
      title="Клиентская база"
      subtitle="Родители и дети выбранного направления академии."
    />
    <AcademyTabs v-model="tab" :options="TABS" label="Раздел клиентской базы" />
    <AcademyClients :sport="sport" />
  </AdminLayout>
</template>
