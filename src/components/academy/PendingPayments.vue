<script setup lang="ts">
/** Очередь админа: абонемент станет активным только после подтверждения оплаты. */
import { computed, onMounted, ref } from 'vue'
import { Check, LoaderCircle, Wallet } from 'lucide-vue-next'

import { formatPhone, type SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import { ApiError } from '@/services/api'
import {
  listPendingSubscriptions,
  PAYMENT_METHOD_LABELS,
  runSubscriptionAction,
  type Subscription,
} from '@/services/academySubscriptions'
import { setPending, type PendingMap } from '@/utils/pending'
import { formatDay, todayInAlmaty } from '@/utils/subscription'
import StateBlock from './StateBlock.vue'
import SubscriptionActionModal from './SubscriptionActionModal.vue'
import { buttonDanger, buttonPrimary, buttonSize, panelHeader, panelHint, panelTitle } from './ui'

const props = defineProps<{ sport: SportKey }>()

const items = ref<Subscription[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const savingIds = ref<PendingMap<number>>({})
const cancelling = ref<Subscription | null>(null)

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  return items.value.length ? ('ready' as const) : ('empty' as const)
})

const nameOf = (item: Subscription) => item.student_name || `Ученик №${item.user_id}`

/** created_at — момент времени со смещением: день берём по Алматы, а не из строки. */
const createdDay = (value?: string | null) =>
  value ? formatDay(todayInAlmaty(new Date(value))) : '—'

async function load() {
  loading.value = true
  try {
    items.value = await listPendingSubscriptions(props.sport)
    loadError.value = ''
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить очередь.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

async function confirm(item: Subscription) {
  if (savingIds.value[item.id]) return
  savingIds.value = setPending(savingIds.value, item.id, true)
  actionError.value = ''
  try {
    await runSubscriptionAction(props.sport, item.id, 'confirm-payment')
    items.value = items.value.filter((other) => other.id !== item.id)
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Не удалось подтвердить оплату.'
    // Оплату уже обработал другой админ — убираем устаревшую строку.
    if (e instanceof ApiError && e.status === 409) await load()
  } finally {
    savingIds.value = setPending(savingIds.value, item.id, false)
  }
}

function onCancelled() {
  items.value = items.value.filter((other) => other.id !== cancelling.value?.id)
  cancelling.value = null
}
</script>

<template>
  <div>
    <div :class="panelHeader">
      <div>
        <h2 :class="panelTitle">Ожидают подтверждения оплаты</h2>
        <p :class="panelHint">
          Проверьте поступление денег и подтвердите — после этого абонемент станет активным.
        </p>
      </div>
    </div>
    <p v-if="actionError" class="px-5 pt-4 text-theme-sm text-error-700 sm:px-6" role="alert">
      {{ actionError }}
    </p>
    <StateBlock
      :state="state"
      :error="loadError"
      :rows="4"
      empty-title="Все оплаты подтверждены"
      empty-hint="Новые абонементы появятся здесь сразу после оформления."
      @retry="load"
    >
      <template #icon><Wallet class="h-5 w-5" aria-hidden="true" /></template>
      <ul class="divide-y divide-gray-100 dark:divide-gray-800/70">
        <li
          v-for="item in items"
          :key="item.id"
          class="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
        >
          <div class="min-w-0 text-theme-xs text-gray-600 dark:text-gray-400">
            <p class="text-theme-sm font-semibold text-gray-900 dark:text-white">
              {{ nameOf(item) }} · {{ formatTenge(item.final_price) }}
            </p>
            <p class="mt-1">
              {{ item.type_name }} · {{ formatDay(item.start_date) }}–{{ formatDay(item.end_date) }}
              ·
              {{ PAYMENT_METHOD_LABELS[item.payment_method] ?? item.payment_method }}
              <template v-if="item.group_name"> · {{ item.group_name }}</template>
            </p>
            <p v-if="item.discount_amount" class="mt-1">
              Цена {{ formatTenge(item.base_price) }}, скидка
              {{ formatTenge(item.discount_amount) }}
              <template v-if="item.discount_name || item.custom_discount_reason">
                — {{ item.discount_name || item.custom_discount_reason }}
              </template>
            </p>
            <p class="mt-1">
              <template v-if="item.parent_phone">{{ formatPhone(item.parent_phone) }} · </template>
              Оформил(а): {{ item.created_by_name || '—' }}, {{ createdDay(item.created_at) }}
            </p>
          </div>
          <div class="flex shrink-0 gap-2">
            <button
              type="button"
              :class="[buttonPrimary, buttonSize.sm]"
              :disabled="savingIds[item.id]"
              @click="confirm(item)"
            >
              <LoaderCircle
                v-if="savingIds[item.id]"
                class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <Check v-else class="h-3.5 w-3.5" aria-hidden="true" />
              Подтвердить
            </button>
            <button
              type="button"
              :class="[buttonDanger, buttonSize.sm]"
              :disabled="savingIds[item.id]"
              @click="cancelling = item"
            >
              Отменить
            </button>
          </div>
        </li>
      </ul>
    </StateBlock>

    <SubscriptionActionModal
      v-if="cancelling"
      :sport="sport"
      :subscription-id="cancelling.id"
      :start-date="cancelling.start_date"
      :end-date="cancelling.end_date"
      :student-name="nameOf(cancelling)"
      action="cancel"
      @close="cancelling = null"
      @done="onCancelled"
    />
  </div>
</template>
