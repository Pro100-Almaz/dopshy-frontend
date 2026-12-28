<script setup lang="ts">
import { computed } from 'vue'

import type { Booking } from '@/types'
import { formatPhone } from '@/services/academy'
import { formatPrice, remainingLabel } from '@/services/booking'
import { avansExpected } from '@/utils/bookingMoney'

// Разбивка оплат брони — общая для окна «Оплаты» и вкладки «Возврат».
// `refundedTotal` / `paidTotal` можно передать с /refunds — там они свежее, чем в брони.
const props = defineProps<{ booking: Booking; refundedTotal?: number; paidTotal?: number }>()

const rows = computed(() => [
  { label: 'Бот (удаленная оплата)', value: props.booking.paidBot },
  { label: 'Kaspi QR', value: props.booking.paidKaspiQr },
  { label: 'Наличные', value: props.booking.paidCash },
  {
    label: 'Аванс',
    value: props.booking.avansReceived ? props.booking.paidAvans : 0,
    expected: avansExpected(props.booking),
  },
])

const refunded = computed(() => props.refundedTotal ?? props.booking.refundedTotal ?? 0)
const paid = computed(() => props.paidTotal ?? props.booking.paidReceived)
// Возврат, оформленный в этом же окне, в остатке брони ещё не учтён.
const remaining = computed(() =>
  remainingLabel({
    hasContract: props.booking.hasContract,
    remaining:
      props.booking.remaining == null
        ? null
        : props.booking.remaining + refunded.value - props.booking.refundedTotal,
  }),
)
</script>

<template>
  <dl class="space-y-2.5">
    <div v-for="r in rows" :key="r.label" class="flex items-center justify-between text-sm">
      <dt class="text-gray-600 dark:text-gray-400">{{ r.label }}</dt>
      <dd class="font-medium tabular-nums text-gray-800 dark:text-white/90">
        {{ r.expected ? `ждём ${formatPrice(booking.paidAvans)}` : formatPrice(r.value) }}
      </dd>
    </div>

    <div
      class="mt-1 flex items-center justify-between border-t border-gray-200 pt-3 text-sm dark:border-gray-800"
    >
      <dt class="font-semibold text-gray-700 dark:text-gray-300">Получено</dt>
      <dd class="font-semibold tabular-nums text-success-700 dark:text-success-500">
        {{ formatPrice(paid) }}
      </dd>
    </div>
    <div v-if="refunded > 0" class="flex items-center justify-between text-sm">
      <dt class="text-gray-600 dark:text-gray-400">Возвращено</dt>
      <dd class="font-medium tabular-nums text-error-600 dark:text-error-500">
        − {{ formatPrice(refunded) }}
      </dd>
    </div>
    <div class="flex items-center justify-between text-sm">
      <dt class="text-gray-600 dark:text-gray-400">Остаток</dt>
      <dd class="font-medium tabular-nums text-warning-700 dark:text-warning-400">
        {{ remaining }}
      </dd>
    </div>
    <div class="flex items-center justify-between text-sm">
      <dt class="text-gray-600 dark:text-gray-400">Итого</dt>
      <dd class="font-medium tabular-nums text-gray-800 dark:text-white/90">
        {{ formatPrice(booking.total) }}
      </dd>
    </div>
    <div class="flex items-center justify-between gap-3 text-sm">
      <dt class="text-gray-600 dark:text-gray-400">Счёт Kaspi выставлен на</dt>
      <dd class="font-medium tabular-nums text-gray-800 dark:text-white/90">
        {{ formatPhone(booking.kaspiPhone ?? '') }}
      </dd>
    </div>
  </dl>
</template>
