<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue'
import { Loader2, X } from 'lucide-vue-next'

import Modal from '@/components/ui/Modal.vue'
import ModalBackButton from '@/components/ui/ModalBackButton.vue'
import BookingMoneyButtons from '@/components/bookings/BookingMoneyButtons.vue'
import BookingRefundPanel from '@/components/bookings/BookingRefundPanel.vue'
import type { Booking, BookingState, Field } from '@/types'
import {
  getManagerFields,
  updateBooking,
  estimateBookingPrice,
  roundTimeUpToHalfHour,
  formatPrice,
  remainingLabel,
  BOOKING_STATE_LABEL,
  bookingStatusOptions,
} from '@/services/booking'
import { formatPhone } from '@/services/academy'
import { ApiError } from '@/services/api'
import { discountUsageLeft, getDiscount, listDiscounts, type Discount } from '@/services/discounts'
import { hasPermission } from '@/services/rbac'
import { useAuthStore } from '@/stores/auth'
import { avansExpected, type BookingMoneyAction } from '@/utils/bookingMoney'

// stacked — открыта поверх модалки с деталями брони: есть «Назад», а «Отмена»/фон возвращают к ней.
// X всегда закрывает всё (emit close); `back` сообщает, был ли записан возврат, чтобы перечитать список.
const props = defineProps<{ booking: Booking; stacked?: boolean }>()
const emit = defineEmits<{
  close: []
  saved: []
  back: [changed: boolean]
  money: [action: BookingMoneyAction]
}>()

const auth = useAuthStore()

const fields = ref<Field[]>([])
const saving = ref(false)
const error = ref('')
const discounts = ref<Discount[]>([])

const statusOptions = computed(() => bookingStatusOptions(props.booking))

// Верхний предел для любой суммы оплаты — защита от опечаток/переполнения.
const MAX_PAYMENT = 10_000_000

// Метка для сырого статуса — известные из справочника, неизвестные показываем как есть.
function stateLabel(state: string): string {
  return BOOKING_STATE_LABEL[state as BookingState] ?? state
}

const form = reactive({
  customerName: '',
  fieldId: '',
  date: '',
  start: '',
  end: '',
  status: 'draft' as string,
  notes: '',
  paidKaspiQr: 0,
  paidCash: 0,
  paidAvans: 0,
  discountId: '',
})

// Снимок исходного расписания брони — чтобы пересчитывать сумму только когда
// поле/дата/время реально изменились, а не на каждое сохранение подряд.
const original = reactive({ fieldId: '', date: '', start: '', end: '' })

function fillFrom(b: Booking) {
  form.customerName = b.customerName
  form.fieldId = b.fieldId
  form.date = b.date
  form.start = b.start
  form.end = b.end
  form.status = b.state
  form.notes = b.notes ?? ''
  form.paidKaspiQr = b.paidKaspiQr
  form.paidCash = b.paidCash
  form.paidAvans = b.paidAvans
  form.discountId = b.discountId ?? ''
  original.fieldId = b.fieldId
  original.date = b.date
  original.start = b.start
  original.end = b.end
}

watch(() => props.booking, fillFrom, { immediate: true })

const scheduleChanged = computed(
  () =>
    form.fieldId !== original.fieldId ||
    form.date !== original.date ||
    form.start !== original.start ||
    form.end !== original.end,
)

// Сумма скидки, зафиксированная на брони в момент применения купона. Бэкенд
// пересчитывает её только при смене discount_id, поэтому после правки суммы
// купона на странице скидок она может расходиться с текущей суммой купона.
const appliedDiscountAmount = computed(() =>
  props.booking.discountId ? (props.booking.discountAmount ?? 0) : 0,
)
const selectedDiscount = computed(() =>
  discounts.value.find((discount) => String(discount.id) === form.discountId),
)
const couponChanged = computed(() => form.discountId !== (props.booking.discountId ?? ''))
// Тот же купон, но его сумма уже изменена — на брони осталась старая сумма.
const couponAmountOutdated = computed(
  () =>
    !couponChanged.value &&
    selectedDiscount.value != null &&
    selectedDiscount.value.discount_amount !== appliedDiscountAmount.value,
)

// Бронь по договору (деньги ведутся на договоре) и внутренняя бронь FS Dopsy (0 ₸):
// сумму, скидку и оплаты здесь не показываем и не отправляем.
const noMoney = computed(() => props.booking.hasContract || props.booking.isFsDopsy)

// У закрытой брони сервер держит деньги, статус и время; имя и заметку править можно.
const closed = computed(() => props.booking.closeStatus === 'closed')

// Переключатель «Редактирование / Возврат». Возврат — для admin, super_admin и
// arena_manager; у брони по договору и FS Dopsy возвращать нечего.
type ModalMode = 'edit' | 'refund'
const MODES: { value: ModalMode; label: string }[] = [
  { value: 'edit', label: 'Редактирование' },
  { value: 'refund', label: 'Возврат' },
]
const canRefund = computed(() => !noMoney.value && hasPermission(auth.role, 'bookingRefund'))
const mode = ref<ModalMode>('edit')
// Возврат уже записан на бэкенде — при закрытии окна список нужно перечитать.
const refundedHere = ref(false)

function close() {
  if (refundedHere.value) emit('saved')
  emit('close')
}

function back() {
  emit('back', refundedHere.value)
}

// Отмена и клик по фону: в стеке — шаг назад, иначе — закрыть.
function dismiss() {
  if (props.stacked) back()
  else close()
}

const modeClass = (active: boolean) =>
  [
    'focus-ring flex-1 rounded-lg px-3 py-1.5 text-theme-xs font-semibold transition-colors duration-150',
    active
      ? 'bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white'
      : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200',
  ].join(' ')

const selectedField = computed(() => fields.value.find((f) => f.id === form.fieldId))

// Новая сумма — считается только пока время/поле/дата реально отличаются от
// исходных и заполнены корректно; иначе бэкенд оставляет исходную цену.
const recalculatedTotal = computed(() => {
  if (!scheduleChanged.value || !selectedField.value) return null
  if (!form.date || !form.start || !form.end || form.end <= form.start) return null
  return estimateBookingPrice(selectedField.value, form.date, form.start, form.end)
})

// Ручной ввод времени всегда идёт целыми получасами — снапим на реальном
// вводе пользователя (native 'change'), а не при программном fillFrom.
function snapStart() {
  if (form.start) form.start = roundTimeUpToHalfHour(form.start)
}
function snapEnd() {
  if (form.end) form.end = roundTimeUpToHalfHour(form.end)
}

onMounted(async () => {
  try {
    const [loadedFields, available] = await Promise.all([
      getManagerFields(),
      noMoney.value
        ? Promise.resolve([])
        : listDiscounts({ phone: props.booking.customerPhone, available_only: true }),
    ])
    fields.value = loadedFields
    discounts.value = available
    if (
      !noMoney.value &&
      props.booking.discountId &&
      !discounts.value.some((discount) => String(discount.id) === props.booking.discountId)
    ) {
      const current = await getDiscount(Number(props.booking.discountId))
      discounts.value.unshift(current)
    }
  } catch {
    // Список полей недоступен — оставляем текущее поле как единственный вариант.
    fields.value = []
  }
})

async function save() {
  error.value = ''
  if (!form.customerName.trim()) {
    error.value = 'Укажите имя клиента'
    return
  }
  if (!closed.value && form.end <= form.start) {
    error.value = 'Время окончания должно быть позже начала'
    return
  }
  const payments = noMoney.value
    ? []
    : [
        { value: Number(form.paidKaspiQr), label: 'Kaspi QR' },
        { value: Number(form.paidCash), label: 'Наличные' },
        { value: Number(form.paidAvans), label: 'Аванс' },
      ]
  const over = payments.find((p) => p.value > MAX_PAYMENT)
  if (over) {
    error.value = `Сумма «${over.label}» не может превышать ${MAX_PAYMENT.toLocaleString('ru-RU')} ₸`
    return
  }
  saving.value = true
  try {
    if (closed.value) {
      await updateBooking(props.booking.id, {
        customer_name: form.customerName.trim(),
        notes: form.notes.trim(),
      })
      emit('saved')
      return
    }
    await updateBooking(props.booking.id, {
      field_id: Number(form.fieldId),
      time_start: form.start,
      time_end: form.end,
      date: form.date,
      end_date: form.date,
      ...(props.booking.isFsDopsy ? {} : { customer_name: form.customerName.trim() }),
      status: form.status as BookingState,
      notes: form.notes.trim(),
      ...(noMoney.value
        ? {}
        : {
            ...(recalculatedTotal.value != null ? { price_total: recalculatedTotal.value } : {}),
            paid_kaspi_qr: Number(form.paidKaspiQr) || 0,
            paid_cash: Number(form.paidCash) || 0,
            paid_avans: Number(form.paidAvans) || 0,
            discount_id: form.discountId ? Number(form.discountId) : null,
          }),
    })
    emit('saved')
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) {
      error.value = 'Доступная бронь не найдена'
    } else {
      error.value = e instanceof Error ? e.message : 'Не удалось сохранить бронь'
    }
  } finally {
    saving.value = false
  }
}

const inputClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800'
</script>

<template>
  <Modal :fullScreenBackdrop="true" @close="dismiss">
    <template #body>
      <div
        class="relative flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
      >
        <div class="relative shrink-0 px-5 pt-5 sm:px-6 sm:pt-6">
          <button
            type="button"
            class="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-white/5 dark:hover:text-white/90"
            aria-label="Закрыть"
            @click="close"
          >
            <X class="h-5 w-5" />
          </button>

          <div class="mb-1 flex items-center gap-1 pr-8">
            <ModalBackButton v-if="stacked" @back="back" />
            <h3 class="text-lg font-semibold text-gray-800 dark:text-white/90">
              {{ mode === 'refund' ? 'Возврат по брони' : 'Редактировать бронь' }}
            </h3>
          </div>
          <p class="mb-5 text-sm text-gray-500 dark:text-gray-400">
            {{ booking.ref
            }}<template v-if="booking.isFsDopsy"> · внутренняя бронь FS Dopsy — без оплаты</template
            ><template v-else-if="booking.hasContract"> · бронь по договору</template>
          </p>

          <div
            v-if="canRefund"
            role="tablist"
            aria-label="Режим окна брони"
            class="mb-5 flex gap-1 rounded-xl border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-white/[0.04]"
          >
            <button
              v-for="m in MODES"
              :key="m.value"
              type="button"
              role="tab"
              :aria-selected="mode === m.value"
              :class="modeClass(mode === m.value)"
              @click="mode = m.value"
            >
              {{ m.label }}
            </button>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6">
          <BookingRefundPanel
            v-if="mode === 'refund'"
            class="pb-5 sm:pb-6"
            :booking="booking"
            @close="dismiss"
            @refunded="refundedHere = true"
          />

          <form v-else class="space-y-4" @submit.prevent="save">
            <p
              v-if="closed"
              class="rounded-lg bg-gray-100 px-4 py-3 text-sm text-gray-700 dark:bg-white/5 dark:text-gray-300"
            >
              Бронь закрыта. Изменить можно только имя и заметку, остальное — после того, как
              администратор откроет её заново.
            </p>
            <template v-if="!noMoney">
              <dl class="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt class="text-gray-600 dark:text-gray-400">Итого</dt>
                  <dd class="font-medium tabular-nums text-gray-900 dark:text-white">
                    {{ formatPrice(booking.total) }}
                  </dd>
                </div>
                <div>
                  <dt class="text-gray-600 dark:text-gray-400">Получено</dt>
                  <dd class="font-medium tabular-nums text-gray-900 dark:text-white">
                    {{ formatPrice(booking.paidReceived) }}
                  </dd>
                </div>
                <div>
                  <dt class="text-gray-600 dark:text-gray-400">Остаток</dt>
                  <dd class="font-medium tabular-nums text-gray-900 dark:text-white">
                    {{ remainingLabel(booking) }}
                  </dd>
                </div>
              </dl>
              <BookingMoneyButtons :booking="booking" @select="emit('money', $event)" />
            </template>

            <!-- Customer name -->
            <div v-if="!booking.isFsDopsy">
              <label
                for="booking-edit-customername"
                class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
              >
                Клиент
              </label>
              <input
                id="booking-edit-customername"
                v-model="form.customerName"
                type="text"
                :class="inputClass"
              />
            </div>

            <fieldset :disabled="closed" class="space-y-4 disabled:opacity-60">
              <!-- Field -->
              <div>
                <label
                  for="booking-edit-fieldid"
                  class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
                >
                  Поле
                </label>
                <select
                  id="booking-edit-fieldid"
                  v-model="form.fieldId"
                  :class="inputClass"
                  class="select-arrow pr-11"
                >
                  <option v-if="!fields.length" :value="form.fieldId">
                    Поле №{{ form.fieldId }}
                  </option>
                  <option v-for="f in fields" :key="f.id" :value="f.id">
                    {{ f.name }}
                  </option>
                </select>
              </div>

              <!-- Date -->
              <div>
                <label
                  for="booking-edit-date"
                  class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
                >
                  Дата
                </label>
                <input id="booking-edit-date" v-model="form.date" type="date" :class="inputClass" />
              </div>

              <!-- Times -->
              <div class="grid grid-cols-2 gap-4">
                <div>
                  <label
                    for="booking-edit-start"
                    class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
                  >
                    Начало
                  </label>
                  <input
                    id="booking-edit-start"
                    v-model="form.start"
                    type="time"
                    step="1800"
                    :class="inputClass"
                    @change="snapStart"
                  />
                </div>
                <div>
                  <label
                    for="booking-edit-end"
                    class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
                  >
                    Конец
                  </label>
                  <input
                    id="booking-edit-end"
                    v-model="form.end"
                    type="time"
                    step="1800"
                    :class="inputClass"
                    @change="snapEnd"
                  />
                </div>
              </div>

              <!-- Recalculated total: shown only while date/time/field actually differ from the original booking -->
              <p
                v-if="!noMoney && recalculatedTotal != null"
                class="rounded-lg bg-brand-50 px-4 py-2.5 text-sm text-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
              >
                Новая сумма: <span class="font-semibold">{{ formatPrice(recalculatedTotal) }}</span>
                <span class="text-brand-600/70 dark:text-brand-400/70">
                  (было {{ formatPrice(booking.total) }})
                </span>
              </p>

              <!-- Status -->
              <div>
                <label
                  for="booking-edit-status"
                  class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400"
                >
                  Статус
                </label>
                <select
                  id="booking-edit-status"
                  v-model="form.status"
                  :class="inputClass"
                  class="select-arrow pr-11"
                >
                  <option
                    v-if="!statusOptions.includes(form.status as BookingState)"
                    :value="form.status"
                  >
                    {{ stateLabel(form.status) }}
                  </option>
                  <option v-for="s in statusOptions" :key="s" :value="s">
                    {{ BOOKING_STATE_LABEL[s] }}
                  </option>
                </select>
              </div>

              <!-- Discount: applied amount on the booking vs. the coupon (coupon amount can change later) -->
              <div v-if="!noMoney">
                <p class="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-400">Скидка</p>
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      for="booking-applied-discount"
                      class="mb-1.5 block text-xs text-gray-500 dark:text-gray-400"
                    >
                      Применено к брони
                    </label>
                    <input
                      id="booking-applied-discount"
                      :value="
                        appliedDiscountAmount ? `− ${formatPrice(appliedDiscountAmount)}` : 'Нет'
                      "
                      type="text"
                      readonly
                      :class="inputClass"
                      class="cursor-default bg-gray-50 dark:bg-white/[0.03]"
                    />
                  </div>
                  <div>
                    <label
                      for="booking-discount-coupon"
                      class="mb-1.5 block text-xs text-gray-500 dark:text-gray-400"
                    >
                      Купон клиента
                    </label>
                    <select
                      id="booking-discount-coupon"
                      v-model="form.discountId"
                      :class="inputClass"
                      class="select-arrow pr-11"
                    >
                      <option value="">Без скидки</option>
                      <option
                        v-for="discount in discounts"
                        :key="discount.id"
                        :value="String(discount.id)"
                      >
                        {{ formatPrice(discount.discount_amount) }} · осталось
                        {{ discountUsageLeft(discount) }}
                      </option>
                    </select>
                  </div>
                </div>
                <p v-if="couponChanged" class="mt-2 text-xs text-brand-700 dark:text-brand-300">
                  После сохранения:
                  {{
                    selectedDiscount
                      ? `− ${formatPrice(selectedDiscount.discount_amount)}`
                      : 'без скидки'
                  }}
                </p>
                <p
                  v-else-if="couponAmountOutdated && selectedDiscount"
                  class="mt-2 text-xs text-warning-700 dark:text-warning-400"
                >
                  Сумма купона изменилась на {{ formatPrice(selectedDiscount.discount_amount) }}, но
                  к брони применено {{ formatPrice(appliedDiscountAmount) }}.
                </p>
              </div>
            </fieldset>

            <!-- Notes -->
            <div>
              <label class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                Заметка
              </label>
              <textarea
                v-model="form.notes"
                rows="3"
                placeholder="Заметка к брони (необязательно)"
                :class="inputClass"
                class="h-auto resize-y"
              ></textarea>
            </div>

            <dl v-if="!noMoney" class="flex items-center justify-between gap-3 text-sm">
              <dt class="text-gray-600 dark:text-gray-400">Счёт Kaspi выставлен на</dt>
              <dd class="font-medium tabular-nums text-gray-800 dark:text-white/90">
                {{ formatPhone(booking.kaspiPhone ?? '') }}
              </dd>
            </dl>

            <!-- Payments -->
            <fieldset
              v-if="!noMoney"
              :disabled="closed"
              class="grid grid-cols-1 items-end gap-4 disabled:opacity-60 sm:grid-cols-3"
            >
              <div>
                <label class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                  Kaspi QR
                </label>
                <input
                  v-model.number="form.paidKaspiQr"
                  type="number"
                  min="0"
                  :max="MAX_PAYMENT"
                  step="1"
                  inputmode="numeric"
                  :class="inputClass"
                />
              </div>
              <div>
                <label class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                  Наличные
                </label>
                <input
                  v-model.number="form.paidCash"
                  type="number"
                  min="0"
                  :max="MAX_PAYMENT"
                  step="1"
                  inputmode="numeric"
                  :class="inputClass"
                />
              </div>
              <div>
                <label class="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-400">
                  {{ avansExpected(booking) ? 'Аванс (ждём)' : 'Аванс' }}
                </label>
                <input
                  v-model.number="form.paidAvans"
                  type="number"
                  min="0"
                  :max="MAX_PAYMENT"
                  step="1"
                  inputmode="numeric"
                  :class="inputClass"
                />
              </div>
            </fieldset>

            <p v-if="error" class="text-sm text-error-600 dark:text-error-500">{{ error }}</p>

            <div
              class="sticky bottom-0 -mx-5 flex justify-end gap-3 border-t border-gray-100 bg-white px-5 pb-5 pt-3 dark:border-gray-800 dark:bg-gray-900 sm:-mx-6 sm:px-6 sm:pb-6"
            >
              <button
                type="button"
                class="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/[0.03]"
                @click="dismiss"
              >
                Отмена
              </button>
              <button
                type="submit"
                :disabled="saving"
                class="inline-flex items-center gap-2 rounded-lg bg-success-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-success-800 disabled:opacity-60"
              >
                <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
                Сохранить
              </button>
            </div>
          </form>
        </div>
      </div>
    </template>
  </Modal>
</template>
