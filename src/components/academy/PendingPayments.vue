<script setup lang="ts">
/** Неоплаченные абонементы: станут активными, когда менеджер или админ внесёт оплату. */
import { computed, onMounted, ref } from 'vue'
import { Banknote, Wallet } from 'lucide-vue-next'

import { formatPhone, type SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import {
  listPendingSubscriptions,
  PAYMENT_METHOD_LABELS,
  type Subscription,
} from '@/services/academySubscriptions'
import { useAuthStore } from '@/stores/auth'
import { formatDay, paidTerm, todayInAlmaty } from '@/utils/subscription'
import PaymentReceiveModal from './PaymentReceiveModal.vue'
import StateBlock from './StateBlock.vue'
import SubscriptionActionModal from './SubscriptionActionModal.vue'
import { buttonDanger, buttonPrimary, buttonSize, panelHeader, panelHint, panelTitle } from './ui'

const props = defineProps<{ sport: SportKey }>()

const auth = useAuthStore()

const items = ref<Subscription[]>([])
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const notice = ref('')
const paying = ref<Subscription | null>(null)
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

function onPaid(subscription: Subscription) {
  notice.value = `${paying.value ? nameOf(paying.value) : ''}: оплата внесена. ${paidTerm(subscription)}`
  items.value = items.value.filter((item) => item.id !== paying.value?.id)
  paying.value = null
}

async function onStale(message: string) {
  paying.value = null
  actionError.value = message
  await load()
}

function openPayment(item: Subscription) {
  notice.value = ''
  actionError.value = ''
  paying.value = item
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
        <h2 :class="panelTitle">Ожидают оплаты</h2>
        <p :class="panelHint">
          Получили деньги — внесите оплату: абонемент станет активным, а срок — точным.
        </p>
      </div>
    </div>
    <p v-if="notice" class="px-5 pt-4 text-theme-sm text-pitch-700 dark:text-pitch-400 sm:px-6" role="status">
      {{ notice }}
    </p>
    <p v-if="actionError" class="px-5 pt-4 text-theme-sm text-error-700 sm:px-6 dark:text-error-400" role="alert">
      {{ actionError }}
    </p>
    <StateBlock
      :state="state"
      :error="loadError"
      :rows="4"
      empty-title="Все абонементы оплачены"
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
              {{ item.type_name }} · предварительно {{ formatDay(item.start_date) }}–{{
                formatDay(item.end_date)
              }}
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
              @click="openPayment(item)"
            >
              <Banknote class="h-3.5 w-3.5" aria-hidden="true" />
              Внести оплату
            </button>
            <button
              v-if="auth.isAcademyAdmin"
              type="button"
              :class="[buttonDanger, buttonSize.sm]"
              @click="cancelling = item"
            >
              Отменить
            </button>
          </div>
        </li>
      </ul>
    </StateBlock>

    <PaymentReceiveModal
      v-if="paying"
      :sport="sport"
      :subscription-id="paying.id"
      :student-name="nameOf(paying)"
      :amount="paying.final_price"
      :payment-method="paying.payment_method"
      @close="paying = null"
      @done="onPaid"
      @stale="onStale"
    />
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
