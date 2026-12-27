<script setup lang="ts">
/** «Касса за день»: внесённые оплаты и итоги по способам. */
import { computed, ref, watch } from 'vue'
import { Banknote } from 'lucide-vue-next'

import AcademyHeader from '@/components/academy/AcademyHeader.vue'
import StateBlock from '@/components/academy/StateBlock.vue'
import StatusPill from '@/components/academy/StatusPill.vue'
import { inputSm, panel, td, th } from '@/components/academy/ui'
import AdminLayout from '@/components/layout/AdminLayout.vue'
import type { SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import {
  getPaymentsLog,
  PAYMENT_METHOD_LABELS,
  type PaymentsLog,
} from '@/services/academySubscriptions'
import { todayInAlmaty } from '@/utils/subscription'

const props = defineProps<{ sport: SportKey }>()

const today = todayInAlmaty()
const date = ref(today)
const log = ref<PaymentsLog | null>(null)
const loading = ref(false)
const loadError = ref('')

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  return log.value?.payments.length ? ('ready' as const) : ('empty' as const)
})

let loadSeq = 0
async function load() {
  // Поле даты на секунду пустеет, пока её набирают с клавиатуры.
  if (!date.value) return
  const seq = ++loadSeq
  loading.value = true
  loadError.value = ''
  try {
    const next = await getPaymentsLog(props.sport, date.value)
    if (seq === loadSeq) log.value = next
  } catch (e) {
    if (seq !== loadSeq) return
    log.value = null
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить кассу.'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}
watch([() => props.sport, date], load, { immediate: true })

const MARKS: Record<string, string> = { cancelled: 'Отменён позже', deleted: 'Ученик удалён' }
const markOf = (status?: string) => (status ? MARKS[status] : undefined)

const clock = new Intl.DateTimeFormat('ru-RU', { timeStyle: 'short', timeZone: 'Asia/Almaty' })
function timeOf(value: string): string {
  const moment = new Date(value)
  return Number.isNaN(moment.getTime()) ? '—' : clock.format(moment)
}
</script>

<template>
  <AdminLayout>
    <AcademyHeader
      :sport="sport"
      title="Касса за день"
      subtitle="Кто и сколько оплатил, каким способом и кто принял деньги."
    />
    <section :class="panel">
      <div class="border-b border-gray-200 px-5 py-4 dark:border-gray-800 sm:px-6">
        <label class="flex items-center gap-3 text-theme-sm text-gray-700 dark:text-gray-300">
          Дата
          <input v-model="date" type="date" :max="today" :class="[inputSm, 'max-w-44']" />
        </label>
      </div>
      <StateBlock
        :state="state"
        :error="loadError"
        :rows="5"
        empty-title="За этот день оплат нет"
        empty-hint="Оплата попадает сюда, как только её внесли по абонементу."
        @retry="load"
      >
        <template #icon><Banknote class="h-5 w-5" aria-hidden="true" /></template>
        <template v-if="log">
          <div class="md:overflow-x-auto">
            <table class="w-full max-md:block md:min-w-[44rem]">
              <thead class="max-md:sr-only">
                <tr class="border-b border-gray-200 dark:border-gray-800">
                  <th :class="th">Время</th>
                  <th :class="th">Ученик</th>
                  <th :class="th">Абонемент</th>
                  <th :class="[th, 'text-right']">Сумма</th>
                  <th :class="th">Способ</th>
                  <th :class="th">Кто принял</th>
                </tr>
              </thead>
              <tbody class="text-theme-sm max-md:block text-gray-800 dark:text-gray-200">
                <tr
                  v-for="item in log.payments"
                  :key="item.subscription_id"
                  class="border-b border-gray-100 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:px-5 max-md:py-3.5 dark:border-gray-800/70"
                >
                  <td :class="[td, 'tabular-nums max-md:order-6 max-md:p-0! max-md:text-right']">{{ timeOf(item.confirmed_at) }}</td>
                  <td :class="[td, 'font-semibold text-gray-900 [overflow-wrap:anywhere] max-md:order-1 max-md:p-0! dark:text-white']">
                    {{ item.student_name || '—' }}
                  </td>
                  <td :class="[td, 'max-md:order-3 max-md:p-0!']">
                    {{ item.type_name || '—' }}
                    <StatusPill v-if="markOf(item.status)" class="whitespace-nowrap">
                      {{ markOf(item.status) }}
                    </StatusPill>
                  </td>
                  <td :class="[td, 'whitespace-nowrap text-right font-semibold tabular-nums max-md:order-2 max-md:p-0!']">
                    {{ formatTenge(item.amount) }}
                  </td>
                  <td :class="[td, 'max-md:order-4 max-md:p-0! max-md:text-right']">
                    {{ PAYMENT_METHOD_LABELS[item.payment_method] ?? item.payment_method }}
                  </td>
                  <td :class="[td, 'max-md:order-5 max-md:p-0!']">
                    <span class="text-gray-600 dark:text-gray-400 md:hidden">Кто принял: </span>
                    {{ item.confirmed_by_name || item.confirmed_by_email || '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <dl class="grid grid-cols-2 gap-4 px-5 py-4 sm:grid-cols-4 sm:px-6">
            <div v-for="(label, method) in PAYMENT_METHOD_LABELS" :key="method">
              <dt class="text-theme-xs text-gray-600 dark:text-gray-400">{{ label }}</dt>
              <dd class="text-theme-sm font-semibold tabular-nums text-gray-900 dark:text-white">
                {{ formatTenge(log.totals[method]) }}
              </dd>
            </div>
            <div>
              <dt class="text-theme-xs text-gray-600 dark:text-gray-400">Всего</dt>
              <dd class="text-base font-bold tabular-nums text-gray-900 dark:text-white">
                {{ formatTenge(log.totals.total) }}
              </dd>
            </div>
          </dl>
        </template>
      </StateBlock>
    </section>
  </AdminLayout>
</template>
