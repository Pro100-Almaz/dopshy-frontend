<script setup lang="ts">
/** «Внести оплату»: сумма только для просмотра, способ можно поправить. */
import { ref } from 'vue'

import type { SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import {
  confirmPayment,
  type PaymentMethod,
  type Subscription,
} from '@/services/academySubscriptions'
import { ApiError } from '@/services/api'
import { apiFieldErrors } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import ModalFooter from './ModalFooter.vue'
import PaymentMethodField from './PaymentMethodField.vue'

const props = defineProps<{
  sport: SportKey
  subscriptionId: number
  studentName: string
  amount: number
  /** Неизвестен — не угадываем: в кассе он важен, пусть выберет человек. */
  paymentMethod?: PaymentMethod | null
}>()
const emit = defineEmits<{
  close: []
  done: [subscription: Subscription]
  /** Абонемент уже оплатили или отменили без нас: список на экране устарел. */
  stale: [message: string]
}>()

const method = ref<PaymentMethod | ''>(props.paymentMethod ?? '')
const methodError = ref('')
const error = ref('')
const saving = ref(false)

async function submit() {
  if (saving.value) return
  error.value = ''
  methodError.value = method.value ? '' : 'Выберите способ оплаты.'
  if (!method.value) return

  saving.value = true
  try {
    emit('done', await confirmPayment(props.sport, props.subscriptionId, method.value))
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Не удалось внести оплату.'
    if (e instanceof ApiError && (e.code === 'ALREADY_CONFIRMED' || e.code === 'INVALID_STATE')) {
      emit('stale', `${props.studentName}: ${message}`)
      return
    }
    methodError.value = apiFieldErrors(e).payment_method ?? ''
    if (!methodError.value) error.value = message
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('close')
}
</script>

<template>
  <AcademyModal title="Внести оплату" :subtitle="studentName" @close="close">
    <form class="space-y-4" novalidate @submit.prevent="submit">
      <div class="rounded-xl bg-gray-50 px-4 py-3 dark:bg-white/[0.04]">
        <p class="text-theme-xs text-gray-600 dark:text-gray-400">Сумма к оплате</p>
        <p class="text-xl font-bold tabular-nums text-gray-900 dark:text-white">
          {{ formatTenge(amount) }}
        </p>
      </div>
      <PaymentMethodField v-model="method" name="receive-payment" :error="methodError" />
      <ModalFooter submit-label="Оплата получена" :saving="saving" :error="error" @cancel="close" />
    </form>
  </AcademyModal>
</template>
