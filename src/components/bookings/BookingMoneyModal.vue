<script setup lang="ts">
/** Закрытие брони после игры, отметка аванса и их отмена. */
import { computed, ref } from 'vue'

import AcademyModal from '@/components/academy/AcademyModal.vue'
import ModalFooter from '@/components/academy/ModalFooter.vue'
import { input, label } from '@/components/academy/ui'
import { ApiError } from '@/services/api'
import { closeBooking, formatPrice, markAvansReceived, reopenBooking } from '@/services/booking'
import type { Booking } from '@/types'
import { avansExpected, remainingAfterClose, type BookingMoneyAction } from '@/utils/bookingMoney'

const props = defineProps<{ booking: Booking; action: BookingMoneyAction }>()
// stale — бронь уже закрыл или открыл кто-то другой: список пора перечитать.
const emit = defineEmits<{ close: []; done: []; stale: [] }>()

const MAX_PAYMENT = 10_000_000
const TEXT: Record<BookingMoneyAction, { title: string; submit: string }> = {
  close: { title: 'Закрыть бронь', submit: 'Закрыть бронь' },
  avans: { title: 'Аванс получен', submit: 'Подтвердить' },
  undoAvans: { title: 'Отменить отметку об авансе', submit: 'Отменить отметку' },
  reopen: { title: 'Открыть бронь заново', submit: 'Открыть заново' },
}

// Сервер ждёт итоговые суммы за бронь, а не доплату, поэтому поля уже заполнены.
const cash = ref<number | ''>(props.booking.paidCash)
const qr = ref<number | ''>(props.booking.paidKaspiQr)
const avansGot = ref(false)
const amount = ref<number | ''>(props.booking.paidAvans || '')
const comment = ref('')
const saving = ref(false)
const error = ref('')

const showAvans = computed(() => avansExpected(props.booking))
const left = computed(() =>
  remainingAfterClose(props.booking, {
    cash: Number(cash.value) || 0,
    qr: Number(qr.value) || 0,
    avans: avansGot.value,
  }),
)

async function submit() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  const id = props.booking.id
  const text = comment.value.trim() || undefined
  try {
    if (props.action === 'close')
      await closeBooking(id, {
        paid_cash: Number(cash.value),
        paid_kaspi_qr: Number(qr.value),
        comment: text,
        ...(avansGot.value ? { avans_received: true } : {}),
      })
    else if (props.action === 'reopen') await reopenBooking(id, text)
    else if (props.action === 'undoAvans') await markAvansReceived(id, { received: false })
    else await markAvansReceived(id, { received: true, amount: Number(amount.value) })
    emit('done')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось сохранить'
    if (e instanceof ApiError && e.status === 409) emit('stale')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AcademyModal
    :title="TEXT[action].title"
    :subtitle="`${booking.ref} · ${booking.customerName} · ${booking.start}–${booking.end}`"
    @close="$emit('close')"
  >
    <form class="space-y-4" @submit.prevent="submit">
      <template v-if="action === 'close'">
        <dl class="space-y-2 text-theme-sm text-gray-600 dark:text-gray-400">
          <div class="flex justify-between gap-4">
            <dt>Итого</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">
              {{ formatPrice(booking.total) }}
            </dd>
          </div>
          <div class="flex justify-between gap-4">
            <dt>Уже получено</dt>
            <dd class="tabular-nums text-gray-900 dark:text-white">
              {{ formatPrice(booking.paidReceived) }}
            </dd>
          </div>
        </dl>

        <label
          v-if="showAvans"
          class="flex min-h-11 cursor-pointer items-center gap-3 text-theme-sm text-gray-800 dark:text-gray-200"
        >
          <input v-model="avansGot" type="checkbox" class="h-5 w-5 shrink-0 accent-pitch-700" />
          Аванс {{ formatPrice(booking.paidAvans) }} получен
        </label>

        <div class="grid grid-cols-2 gap-3">
          <label>
            <span :class="label">Наличные, ₸</span>
            <input
              v-model.number="cash"
              type="number"
              min="0"
              :max="MAX_PAYMENT"
              step="1"
              inputmode="numeric"
              required
              :class="input"
            />
          </label>
          <label>
            <span :class="label">Kaspi QR, ₸</span>
            <input
              v-model.number="qr"
              type="number"
              min="0"
              :max="MAX_PAYMENT"
              step="1"
              inputmode="numeric"
              required
              :class="input"
            />
          </label>
        </div>
        <p class="text-theme-xs text-gray-600 dark:text-gray-400">
          Впишите всю сумму за бронь, без аванса, а не только доплату.
        </p>
      </template>

      <template v-else-if="action === 'avans'">
        <p class="text-theme-sm text-gray-600 dark:text-gray-400">
          Аванс попадёт в «Получено», а бронь станет подтверждённой.
        </p>
        <label class="block">
          <span :class="label">Сумма аванса, ₸</span>
          <input
            v-model.number="amount"
            type="number"
            min="1"
            :max="MAX_PAYMENT"
            step="1"
            inputmode="numeric"
            required
            :class="input"
          />
        </label>
      </template>

      <p v-else-if="action === 'undoAvans'" class="text-theme-sm text-gray-600 dark:text-gray-400">
        {{ formatPrice(booking.paidAvans) }} больше не будут считаться полученными. Клиенту деньги
        этим действием не возвращаются.
      </p>
      <p v-else class="text-theme-sm text-gray-600 dark:text-gray-400">
        Бронь снова можно будет менять. Записанные оплаты сохранятся.
      </p>

      <label v-if="action === 'close' || action === 'reopen'" class="block">
        <span :class="label">{{ action === 'close' ? 'Комментарий' : 'Причина' }}</span>
        <textarea
          v-model="comment"
          rows="2"
          maxlength="500"
          placeholder="Необязательно"
          :class="input"
          class="h-auto resize-y py-2.5"
        ></textarea>
      </label>

      <p
        v-if="action === 'close'"
        aria-live="polite"
        class="rounded-lg px-4 py-3 text-theme-sm font-medium"
        :class="
          left === 0
            ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400'
            : 'bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400'
        "
      >
        <template v-if="left > 0">Останется долг {{ formatPrice(left) }}</template>
        <template v-else-if="left < 0">Переплата {{ formatPrice(-left) }}</template>
        <template v-else>Оплачено полностью</template>
      </p>

      <ModalFooter
        :submit-label="TEXT[action].submit"
        :saving="saving"
        :danger="action === 'undoAvans'"
        :error="error"
        @cancel="$emit('close')"
      />
    </form>
  </AcademyModal>
</template>
