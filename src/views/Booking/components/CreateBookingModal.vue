<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Search,
  UserRound,
  X,
} from 'lucide-vue-next'
import {
  checkKaspiPhone,
  createBookingsBatch,
  formatPrice,
  HOLD_WITHOUT_PAYMENT_TTL_MINUTES,
  PREPAYMENT_PER_SLOT,
  RESERVATION_TTL_MINUTES,
} from '@/services/booking'
import {
  createDiscount as createDiscountRequest,
  discountUsageLeft,
  listDiscounts,
  type Discount,
  type DiscountStatus,
} from '@/services/discounts'
import {
  createCustomer as createCustomerRequest,
  findCustomerByPhone,
  type Customer,
} from '@/services/customers'
import { ApiError } from '@/services/api'
import { hasPermission } from '@/services/rbac'
import { useBookingStore } from '@/stores/booking'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; created: [] }>()
const store = useBookingStore(),
  auth = useAuthStore()
const dialog = ref<HTMLDialogElement | null>(null),
  customerDialog = ref<HTMLDialogElement | null>(null),
  discountDialog = ref<HTMLDialogElement | null>(null),
  step = ref<1 | 2 | 3>(1),
  busy = ref(false),
  error = ref('')
const form = reactive({ phone: '', notes: '', prepayment: '', kaspiPhone: '' })
const holdWithoutPayment = ref(false)
const holdCreated = ref(false)
// Внутренняя бронь клуба: клиента, оплаты и сообщений нет, всё проставляет бот.
const fsDopsy = ref(false)
// Бронь админа ждёт подтверждения клиента в WhatsApp (state awaiting_consent).
const consentPending = ref(false)
const customer = ref<Customer | null>(null),
  checked = ref(false),
  customerModal = ref(false),
  customerName = ref(''),
  customerCreating = ref(false)
const discountModal = ref(false),
  discountCreated = ref(false),
  discountCreating = ref(false),
  discountError = ref(''),
  discounts = ref<Discount[]>([]),
  selected = ref<(number | null)[]>([])
const draft = reactive({
  amount: 10000,
  usageLimit: 5,
  condition: '',
  status: 'pending' as DiscountStatus,
})
const isSuper = computed(() => auth.role === 'super_admin')
const canHoldWithoutPayment = computed(() => ['admin', 'super_admin'].includes(auth.role))
const canFsDopsy = computed(() => hasPermission(auth.role, 'arena'))
const canCreateDiscount = computed(() => ['admin', 'super_admin'].includes(auth.role))
const discountDraftValid = computed(
  () =>
    Number(draft.amount) > 0 &&
    Number.isInteger(Number(draft.usageLimit)) &&
    Number(draft.usageLimit) > 0,
)
const canCheckPhone = computed(() => form.phone.replace(/\D/g, '').length > 0)
// A match from /manager/customers is authoritative: contacts/booking rows are
// never used to infer registration in this flow.
const customerReady = computed(() => customer.value !== null)
const rows = computed(() => store.batchSlots)
const selectedRows = computed(() =>
  selected.value.map((id) => discounts.value.find((d) => d.id === id)),
)
const discountTotal = computed(() =>
  rows.value.reduce((sum, _, i) => {
    const interval = store.intervals[i]
    const occurrences = interval ? store.occurrenceCount(interval.id) : 1
    const perOccurrence = Math.min(
      interval?.price ?? 0,
      selectedRows.value[i]?.discount_amount ?? 0,
    )
    return sum + perOccurrence * occurrences
  }, 0),
)
const finalTotal = computed(() => Math.max(0, store.projectedTotal - discountTotal.value))
const kaspiDigits = computed(() => form.kaspiPhone.replace(/\D/g, ''))
const kaspiValid = computed(() => kaspiDigits.value.length === 11)
// Номер для оплаты должен быть подтверждён в Kaspi до создания брони: без счёта
// оплата идёт по ссылке, а слот держится, пока администратор не проверит чек вручную.
type KaspiState = 'idle' | 'checking' | 'valid' | 'invalid' | 'error'
const kaspiState = ref<KaspiState>('idle')
const kaspiCheckedDigits = ref('')
const kaspiName = ref('')
const kaspiMessage = ref('')
/** Проверен именно тот номер, что сейчас в поле — любая правка сбрасывает проверку. */
const kaspiVerified = computed(
  () => kaspiState.value === 'valid' && kaspiCheckedDigits.value === kaspiDigits.value,
)
function resetKaspiCheck() {
  kaspiState.value = 'idle'
  kaspiCheckedDigits.value = ''
  kaspiName.value = ''
  kaspiMessage.value = ''
}
async function checkKaspi() {
  if (!kaspiValid.value || kaspiState.value === 'checking') return
  const digits = kaspiDigits.value
  kaspiState.value = 'checking'
  kaspiCheckedDigits.value = digits
  kaspiName.value = ''
  kaspiMessage.value = ''
  try {
    const res = await checkKaspiPhone(`+${digits}`)
    if (digits !== kaspiDigits.value) return // номер уже изменили — ответ устарел
    if (res.has_kaspi) {
      kaspiState.value = 'valid'
      kaspiName.value = res.client_name ?? ''
    } else {
      kaspiState.value = 'invalid'
      kaspiMessage.value = 'На этом номере нет Kaspi. Укажите другой номер.'
    }
  } catch (e) {
    if (digits !== kaspiDigits.value) return
    kaspiState.value = 'error'
    kaspiMessage.value = e instanceof Error ? e.message : 'Не удалось проверить номер'
  }
}
watch(kaspiDigits, (digits) => {
  if (digits !== kaspiCheckedDigits.value) resetKaspiCheck()
})
/** '77015551212' → '+7 701 555 12 12'. */
function formatKzPhone(raw: string) {
  const d = raw.replace(/\D/g, '')
  if (d.length !== 11) return raw
  return `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}`
}
const prepayment = computed(() =>
  Math.min(finalTotal.value, Math.max(0, Number(form.prepayment) || 0)),
)

function reset() {
  step.value = 1
  busy.value = false
  error.value = ''
  form.phone = ''
  form.notes = ''
  form.prepayment = ''
  form.kaspiPhone = ''
  resetKaspiCheck()
  consentPending.value = false
  holdWithoutPayment.value = false
  holdCreated.value = false
  fsDopsy.value = false
  customer.value = null
  checked.value = false
  discounts.value = []
  selected.value = []
  customerModal.value = false
  customerName.value = ''
  discountModal.value = false
  discountCreated.value = false
  discountError.value = ''
}
async function loadDiscounts() {
  if (!customer.value) return
  discounts.value = await listDiscounts({ phone: customer.value.phone, available_only: true })
}
async function checkCustomer() {
  busy.value = true
  error.value = ''
  try {
    customer.value = await findCustomerByPhone(form.phone)
    checked.value = true
    if (customerReady.value) await loadDiscounts()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось найти клиента'
  } finally {
    busy.value = false
  }
}
function clearCustomerCheck() {
  customer.value = null
  checked.value = false
}
async function createCustomer() {
  if (!canCheckPhone.value || customerCreating.value) return
  customerCreating.value = true
  error.value = ''
  try {
    customer.value = await createCustomerRequest({
      name: customerName.value || undefined,
      phone: form.phone,
      is_regular_customer: false,
    })
    customerModal.value = false
    customerName.value = ''
    await loadDiscounts()
  } catch (e) {
    if (e instanceof ApiError && e.code === 'CONFLICT') {
      customer.value = await findCustomerByPhone(form.phone)
      customerModal.value = false
      if (customer.value) await loadDiscounts()
    } else error.value = e instanceof Error ? e.message : 'Не удалось создать клиента'
  } finally {
    customerCreating.value = false
  }
}
function goNext() {
  if (fsDopsy.value) {
    step.value = 2
    return
  }
  if (!customerReady.value) return
  selected.value = rows.value.map((_, i) => selected.value[i] ?? null)
  step.value = 2
  form.prepayment = String(Math.min(PREPAYMENT_PER_SLOT, finalTotal.value))
  // Номер для оплаты по умолчанию — контактный; менеджер может заменить.
  if (customer.value && !form.kaspiPhone) form.kaspiPhone = formatKzPhone(customer.value.phone)
  // Подставленный номер тоже нужно подтвердить — проверяем сразу.
  if (kaspiValid.value && !kaspiVerified.value) void checkKaspi()
}
function discountAvailable(d: Discount, i: number) {
  const assignedElsewhere = selected.value.reduce<number>((count, id, index) => {
    if (index === i || id !== d.id) return count
    const interval = store.intervals[index]
    return count + (interval ? store.occurrenceCount(interval.id) : 1)
  }, 0)
  const interval = store.intervals[i]
  const neededHere = interval ? store.occurrenceCount(interval.id) : 1
  return discountUsageLeft(d) - assignedElsewhere >= neededHere
}
function recalcPrepayment() {
  form.prepayment = String(Math.min(PREPAYMENT_PER_SLOT, finalTotal.value))
}
async function createDiscount() {
  if (!customer.value || !canCreateDiscount.value || !discountDraftValid.value) return
  discountCreating.value = true
  discountError.value = ''
  try {
    await createDiscountRequest({
      customer_id: customer.value.id,
      discount_amount: Number(draft.amount),
      usage_limit: Number(draft.usageLimit),
      condition: draft.condition.trim() || null,
      status: isSuper.value ? draft.status : 'pending',
    })
    discountModal.value = false
    discountCreated.value = true
    await loadDiscounts()
    window.setTimeout(() => (discountCreated.value = false), 3500)
  } catch (e) {
    discountError.value = e instanceof Error ? e.message : 'Не удалось создать скидку'
  } finally {
    discountCreating.value = false
  }
}
function openDiscountModal() {
  draft.amount = 10000
  draft.usageLimit = 5
  draft.condition = ''
  draft.status = 'pending'
  discountError.value = ''
  discountModal.value = true
}
async function submit() {
  if (fsDopsy.value) return submitFsDopsy()
  if (
    !customerReady.value ||
    !customer.value ||
    (!holdWithoutPayment.value && !kaspiVerified.value)
  )
    return
  busy.value = true
  error.value = ''
  try {
    const res = await createBookingsBatch({
      slots: rows.value.map((row, i) => ({
        ...row,
        discount_id: selected.value[i] ?? null,
      })),
      customer: customer.value.name || undefined,
      customer_id: customer.value.id,
      phone: customer.value.phone,
      notes: form.notes || undefined,
      prepayment: holdWithoutPayment.value ? 0 : prepayment.value,
      reserved_until: holdWithoutPayment.value
        ? HOLD_WITHOUT_PAYMENT_TTL_MINUTES
        : RESERVATION_TTL_MINUTES,
      hold_without_payment: holdWithoutPayment.value,
      kaspi_phone: holdWithoutPayment.value ? undefined : `+${kaspiDigits.value}`,
    })
    consentPending.value = res?.consent?.status === 'pending'
    holdCreated.value = res?.hold_without_payment === true
    step.value = 3
    emit('created')
  } catch (e) {
    if (
      e instanceof ApiError &&
      ['DISCOUNT_NOT_FOUND', 'DISCOUNT_CUSTOMER_MISMATCH', 'DISCOUNT_UNAVAILABLE'].includes(
        e.code ?? '',
      )
    ) {
      selected.value = rows.value.map(() => null)
      await loadDiscounts()
    }
    if (
      e instanceof ApiError &&
      [
        'CUSTOMER_REQUIRED',
        'INVALID_CUSTOMER',
        'CUSTOMER_NOT_FOUND',
        'CUSTOMER_PHONE_MISMATCH',
      ].includes(e.code ?? '')
    ) {
      step.value = 1
      customer.value = null
      checked.value = false
      discounts.value = []
    }
    if (e instanceof ApiError && e.code === 'NO_KASPI') {
      kaspiState.value = 'invalid'
      kaspiMessage.value = 'На этом номере нет Kaspi. Укажите другой номер.'
    } else if (e instanceof ApiError && e.code === 'KASPI_CHECK_FAILED') {
      kaspiState.value = 'error'
      kaspiMessage.value = 'Не удалось проверить номер в Kaspi. Проверьте номер ещё раз.'
    }
    error.value = e instanceof Error ? e.message : 'Не удалось создать бронь'
  } finally {
    busy.value = false
  }
}
async function submitFsDopsy() {
  busy.value = true
  error.value = ''
  try {
    await createBookingsBatch({
      slots: rows.value,
      notes: form.notes || undefined,
      fs_dopsy: true,
    })
    step.value = 3
    emit('created')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось создать бронь'
  } finally {
    busy.value = false
  }
}
// Сняли отметку на втором шаге — клиента ещё не выбирали, возвращаемся к нему.
watch(fsDopsy, (on) => {
  error.value = ''
  if (!on && step.value === 2) step.value = 1
})
function finish() {
  store.clearSlots()
  emit('close')
}
watch(
  () => props.open,
  (open) => {
    if (open) {
      reset()
      dialog.value?.showModal()
    } else dialog.value?.close()
  },
)
watch(
  discountModal,
  (open) => {
    if (open && !discountDialog.value?.open) discountDialog.value?.showModal()
    if (!open && discountDialog.value?.open) discountDialog.value.close()
  },
  { flush: 'post' },
)
watch(
  customerModal,
  (open) => {
    if (open && !customerDialog.value?.open) customerDialog.value?.showModal()
    if (!open && customerDialog.value?.open) customerDialog.value.close()
  },
  { flush: 'post' },
)
</script>

<template>
  <dialog
    ref="dialog"
    class="booking-dialog m-auto w-[min(38rem,94vw)] max-h-[calc(100dvh-1.5rem)] rounded-2xl bg-white p-0 text-gray-800 shadow-xl dark:bg-gray-900 dark:text-white/90"
    @close="props.open && emit('close')"
  >
    <div class="flex max-h-[calc(100dvh-1.5rem)] flex-col">
      <header class="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 sm:py-4">
        <div>
          <h2 class="text-lg font-bold">
            {{
              step === 1
                ? fsDopsy
                  ? 'Внутренняя бронь'
                  : 'Клиент'
                : step === 2
                  ? 'Детали брони'
                  : 'Готово'
            }}
          </h2>
          <p class="text-sm text-gray-500 dark:text-gray-400">{{ store.field?.name }}</p>
        </div>
        <button
          class="-mr-1 shrink-0 rounded-full p-2.5 hover:bg-gray-100 dark:hover:bg-white/[0.06]"
          aria-label="Закрыть"
          @click="emit('close')"
        >
          <X class="h-5 w-5" />
        </button>
      </header>
      <div v-if="step < 3" class="flex gap-2 px-4 pt-4 sm:px-6">
        <i class="h-1 flex-1 rounded bg-success-600"></i
        ><i
          class="h-1 flex-1 rounded"
          :class="step === 2 ? 'bg-success-600' : 'bg-gray-200 dark:bg-gray-700'"
        ></i>
      </div>
      <main class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <label
          v-if="canFsDopsy && step < 3"
          class="mb-5 flex cursor-pointer items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-500/30 dark:bg-brand-500/10"
        >
          <input
            v-model="fsDopsy"
            type="checkbox"
            :disabled="busy"
            class="mt-1 rounded border-gray-300 text-brand-600 focus:ring-brand-500 dark:border-gray-700 dark:text-brand-400"
          />
          <span>
            <b class="block text-sm">FS Dopsy — внутренняя бронь (0 ₸)</b>
            <small class="text-gray-600 dark:text-gray-400"
              >Без клиента, аванса, счёта и сообщений в WhatsApp.</small
            >
          </span>
        </label>
        <section v-if="step === 1 && !fsDopsy" class="space-y-5">
          <div>
            <label class="mb-1 block text-sm font-medium">Номер телефона</label>
            <div class="flex gap-2">
              <input
                v-model="form.phone"
                type="tel"
                placeholder="+7 701 555 12 12"
                class="h-11 min-w-0 flex-1 rounded-lg border px-4"
                @input="clearCustomerCheck"
              /><button
                :disabled="!canCheckPhone || busy"
                class="inline-flex shrink-0 items-center gap-2 rounded-lg bg-gray-900 px-4 text-sm text-white disabled:opacity-40"
                @click="checkCustomer"
              >
                <Search class="h-4 w-4" />Проверить
              </button>
            </div>
            <p
              v-if="form.phone && !canCheckPhone"
              class="mt-1 text-xs text-error-600 dark:text-error-400"
            >
              Введите номер телефона
            </p>
            <p v-else-if="error" class="mt-1 text-xs text-error-600 dark:text-error-400">
              {{ error }}
            </p>
          </div>
          <div
            v-if="customer"
            class="flex items-center gap-3 rounded-xl border border-success-200 bg-success-50 p-4 dark:border-success-500/30 dark:bg-success-500/10"
          >
            <UserRound
              class="h-8 w-8 rounded-full bg-white p-1.5 text-success-700 dark:bg-gray-900 dark:text-success-400"
            />
            <div>
              <b>{{ customer.name }}</b>
              <p class="text-sm text-gray-500 dark:text-gray-400">+{{ customer.phone }}</p>
            </div>
            <CheckCircle2 class="ml-auto h-5 w-5 text-success-600 dark:text-success-400" />
          </div>
          <div v-else-if="checked" class="rounded-xl border border-dashed p-5 text-center">
            <p class="text-sm text-gray-600 dark:text-gray-400">
              {{ customer ? 'Клиент ещё не зарегистрирован' : 'Клиент не найден' }}
            </p>
            <button
              type="button"
              class="mt-3 rounded-lg bg-success-700 px-4 py-2 text-sm text-white"
              @click="customerModal = true"
            >
              Создать клиента
            </button>
          </div>
        </section>
        <section v-else-if="step === 2" class="space-y-5">
          <div class="rounded-xl border">
            <h3 class="border-b px-4 py-3 text-sm font-semibold">Выбранные записи</h3>
            <div
              v-for="(row, i) in rows"
              :key="`${row.date}-${row.time_start}`"
              class="grid gap-3 border-b p-4 last:border-0 sm:grid-cols-[1fr_250px]"
            >
              <div>
                <b class="text-sm">{{ row.date }} · {{ row.time_start }}–{{ row.time_end }}</b>
                <p v-if="!fsDopsy" class="text-xs text-gray-500 dark:text-gray-400">
                  {{ formatPrice(store.intervals[i]?.price ?? 0) }}
                </p>
              </div>
              <label v-if="!fsDopsy" class="text-xs text-gray-500 dark:text-gray-400"
                >Скидка<select
                  v-model="selected[i]"
                  class="select-arrow mt-1 h-10 w-full rounded-lg border bg-white pl-3 pr-9 text-sm dark:bg-gray-900"
                  @change="recalcPrepayment"
                >
                  <option :value="null">Без скидки</option>
                  <option
                    v-for="d in discounts"
                    :key="d.id"
                    :value="d.id"
                    :disabled="!discountAvailable(d, i)"
                  >
                    {{ formatPrice(d.discount_amount) }} · осталось {{ discountUsageLeft(d)
                    }}{{ d.condition ? ` · ${d.condition}` : '' }}
                  </option>
                </select></label
              >
            </div>
          </div>
          <div v-if="!fsDopsy" class="flex justify-between">
            <span></span
            ><button
              v-if="canCreateDiscount"
              class="inline-flex items-center gap-1 text-sm font-medium text-success-700 dark:text-success-400"
              @click="openDiscountModal"
            >
              <BadgePercent class="h-4 w-4" />Создать скидку
            </button>
          </div>
          <p
            v-if="discountCreated"
            class="flex items-center gap-2 rounded-lg bg-success-50 p-3 text-sm text-success-700 dark:bg-success-500/10 dark:text-success-400"
          >
            <CheckCircle2 class="h-4 w-4" />Заявка создана
          </p>
          <label
            v-if="canHoldWithoutPayment && !fsDopsy"
            class="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-500/30 dark:bg-amber-500/10"
          >
            <input
              v-model="holdWithoutPayment"
              type="checkbox"
              class="mt-1 rounded border-gray-300 text-amber-600 focus:ring-amber-500 dark:border-gray-700 dark:text-amber-400"
            />
            <span>
              <b class="block text-sm">Удержать слот 24 часа без оплаты</b>
              <small class="text-gray-600 dark:text-gray-400"
                >Счёт и аванс не создаются. Если оплату не запустить, слот освободится автоматически
                через 24 часа.</small
              >
            </span>
          </label>
          <label v-if="!holdWithoutPayment && !fsDopsy" class="block text-sm font-medium"
            >Предоплата<input
              v-model="form.prepayment"
              type="number"
              min="0"
              :max="finalTotal"
              class="mt-1 h-11 w-full rounded-lg border px-4"
            /><small class="text-gray-500 dark:text-gray-400"
              >По умолчанию: до {{ formatPrice(PREPAYMENT_PER_SLOT) }}</small
            ></label
          >
          <div v-if="!holdWithoutPayment && !fsDopsy" class="text-sm font-medium">
            <label for="kaspi-phone">Номер для оплаты (Kaspi)</label>
            <div class="mt-1 flex gap-2">
              <input
                id="kaspi-phone"
                v-model="form.kaspiPhone"
                type="tel"
                placeholder="+7 701 555 12 12"
                class="h-11 w-full min-w-0 rounded-lg border px-4"
                @keydown.enter.prevent="checkKaspi"
              />
              <button
                type="button"
                :disabled="!kaspiValid || kaspiState === 'checking' || kaspiVerified"
                class="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-success-600 px-4 text-success-700 disabled:border-gray-200 disabled:text-gray-400 dark:text-success-400 dark:disabled:border-gray-800"
                @click="checkKaspi"
              >
                <Loader2 v-if="kaspiState === 'checking'" class="h-4 w-4 animate-spin" />
                <BadgeCheck v-else class="h-4 w-4" />Проверить
              </button>
            </div>
            <small v-if="form.kaspiPhone && !kaspiValid" class="text-error-600 dark:text-error-400"
              >Введите номер полностью: +7 XXX XXX XX XX</small
            >
            <small
              v-else-if="kaspiVerified"
              class="font-medium text-success-700 dark:text-success-400"
              >Kaspi найден<template v-if="kaspiName"> — {{ kaspiName }}</template
              >. Счёт уйдёт на этот номер.</small
            >
            <small
              v-else-if="kaspiState === 'invalid' || kaspiState === 'error'"
              class="text-error-600 dark:text-error-400"
              >{{ kaspiMessage }}</small
            >
            <small v-else class="text-gray-500 dark:text-gray-400"
              >Проверьте номер: пока Kaspi не подтверждён, бронь создать нельзя. На него уйдёт счёт
              на аванс.</small
            >
          </div>
          <label class="block text-sm font-medium"
            >Заметка<textarea
              v-model="form.notes"
              rows="2"
              class="mt-1 w-full rounded-lg border px-4 py-2"
            ></textarea>
          </label>
          <dl class="space-y-2 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.04]">
            <template v-if="!fsDopsy">
              <div class="flex justify-between">
                <dt>Стоимость</dt>
                <dd>{{ formatPrice(store.projectedTotal) }}</dd>
              </div>
              <div class="flex justify-between text-success-700 dark:text-success-400">
                <dt>Скидка</dt>
                <dd>− {{ formatPrice(discountTotal) }}</dd>
              </div>
            </template>
            <div
              class="flex justify-between text-base font-bold"
              :class="!fsDopsy && 'border-t pt-2'"
            >
              <dt>Итого</dt>
              <dd>{{ formatPrice(fsDopsy ? 0 : finalTotal) }}</dd>
            </div>
          </dl>
          <p v-if="error" class="text-sm text-error-600 dark:text-error-400">{{ error }}</p>
        </section>
        <section v-else class="py-10 text-center">
          <CheckCircle2 class="mx-auto h-14 w-14 text-success-600 dark:text-success-400" />
          <h3 class="mt-3 text-xl font-bold">Бронь создана</h3>
          <p v-if="fsDopsy" class="text-sm text-gray-500 dark:text-gray-400">
            Бронь FS Dopsy создана: 0 ₸, без аванса и сообщений клиенту.
          </p>
          <p v-else-if="holdCreated" class="text-sm text-gray-500 dark:text-gray-400">
            Слот удерживается 24 часа без оплаты и без счёта
          </p>
          <p v-else class="text-sm text-gray-500 dark:text-gray-400">
            Предоплата {{ formatPrice(prepayment) }}
          </p>
          <div
            v-if="consentPending"
            class="mx-auto mt-5 flex max-w-sm items-start gap-3 rounded-xl border border-blue-light-200 bg-blue-light-50 p-4 text-left text-sm text-blue-light-700 dark:border-blue-light-500/30 dark:bg-blue-light-500/10 dark:text-blue-light-300"
          >
            <MessageCircle class="mt-0.5 h-5 w-5 shrink-0" />
            <p>
              Клиенту отправлено сообщение в WhatsApp: он должен подтвердить бронь и принять оферту.
              Счёт на аванс уйдёт только после согласия. Без ответа в течение 30 минут бронь
              отменится автоматически.
            </p>
          </div>
        </section>
      </main>
      <footer class="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-6 sm:py-4">
        <button v-if="step === 2" class="inline-flex items-center gap-2 text-sm" @click="step = 1">
          <ArrowLeft class="h-4 w-4" />Назад</button
        ><span v-else></span
        ><button
          v-if="step === 1"
          :disabled="!customerReady && !fsDopsy"
          class="inline-flex items-center gap-2 rounded-full bg-success-700 px-6 py-3 font-semibold text-white disabled:bg-gray-200 dark:disabled:bg-gray-800"
          @click="goNext"
        >
          Далее<ArrowRight class="h-4 w-4" /></button
        ><button
          v-else-if="step === 2"
          :disabled="busy || (!fsDopsy && !holdWithoutPayment && !kaspiVerified)"
          class="inline-flex items-center gap-2 rounded-full bg-success-700 px-6 py-3 font-semibold text-white disabled:opacity-50"
          @click="submit"
        >
          <Loader2 v-if="busy" class="h-4 w-4 animate-spin" />Создать бронь</button
        ><button
          v-else
          class="rounded-full bg-success-700 px-6 py-3 font-semibold text-white"
          @click="finish"
        >
          Готово
        </button>
      </footer>
    </div>
  </dialog>
  <dialog
    ref="customerDialog"
    class="nested-dialog m-auto w-[min(27rem,92vw)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6 dark:bg-gray-900"
    @close="customerModal = false"
    @cancel.prevent="customerModal = false"
  >
    <form @submit.prevent="createCustomer">
      <h3 class="text-lg font-bold">Новый клиент</h3>
      <label class="block text-sm"
        >Имя (необязательно)<input
          v-model="customerName"
          class="mt-1 h-11 w-full rounded-lg border px-4" /></label
      ><label class="mt-3 block text-sm"
        >Телефон<input
          :value="form.phone"
          disabled
          class="mt-1 h-11 w-full rounded-lg border bg-gray-50 px-4 dark:bg-white/[0.04]"
      /></label>
      <p v-if="error" class="mt-3 text-sm text-error-600 dark:text-error-400">{{ error }}</p>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="rounded-lg border px-4 py-2" @click="customerModal = false">
          Отмена</button
        ><button
          :disabled="customerCreating || !canCheckPhone"
          class="inline-flex items-center gap-2 rounded-lg bg-success-700 px-4 py-2 text-white disabled:opacity-50"
        >
          <Loader2 v-if="customerCreating" class="h-4 w-4 animate-spin" />Создать
        </button>
      </div>
    </form>
  </dialog>
  <dialog
    ref="discountDialog"
    class="nested-dialog m-auto w-[min(28rem,92vw)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6 dark:bg-gray-900"
    @close="discountModal = false"
    @cancel.prevent="discountModal = false"
  >
    <form @submit.prevent="createDiscount">
      <h3 class="text-lg font-bold">Новая скидка</h3>
      <label class="block text-sm"
        >Клиент<input
          :value="customer?.name"
          disabled
          class="mt-1 h-11 w-full rounded-lg border bg-gray-50 px-4 dark:bg-white/[0.04]" /></label
      ><label class="mt-3 block text-sm"
        >Сумма<input
          v-model.number="draft.amount"
          type="number"
          min="1"
          class="mt-1 h-11 w-full rounded-lg border px-4" /></label
      ><label class="mt-3 block text-sm"
        >Условие<textarea
          v-model="draft.condition"
          rows="2"
          class="mt-1 w-full rounded-lg border px-4 py-2"
        ></textarea></label
      ><label class="mt-3 block text-sm"
        >Использований<input
          v-model.number="draft.usageLimit"
          type="number"
          min="1"
          class="mt-1 h-11 w-full rounded-lg border px-4" /></label
      ><label class="mt-3 block text-sm"
        >Статус<select
          v-model="draft.status"
          :disabled="!isSuper"
          class="mt-1 h-11 w-full rounded-lg border px-4 disabled:bg-gray-50 dark:disabled:bg-white/[0.04]"
        >
          <option value="pending">Заявлена</option>
          <option value="approved">Подтверждена</option>
          <option value="rejected">Отклонена</option>
        </select></label
      >
      <p v-if="!isSuper" class="mt-2 text-xs text-error-600 dark:text-error-400">
        Только главный админ может менять статус
      </p>
      <p v-if="discountError" class="mt-3 text-sm text-error-600 dark:text-error-400">
        {{ discountError }}
      </p>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" class="rounded-lg border px-4 py-2" @click="discountModal = false">
          Отмена</button
        ><button
          :disabled="discountCreating || !discountDraftValid"
          class="inline-flex items-center gap-2 rounded-lg bg-success-700 px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Loader2 v-if="discountCreating" class="h-4 w-4 animate-spin" />Создать
        </button>
      </div>
    </form>
  </dialog>
</template>
<style scoped>
.booking-dialog::backdrop,
.nested-dialog::backdrop {
  background: rgb(17 24 39/0.55);
  backdrop-filter: blur(2px);
}
.booking-dialog[open],
.nested-dialog[open] {
  animation: modal-in 0.2s ease-out;
}
.nested-dialog {
  z-index: 1000001;
}
@keyframes modal-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
}
</style>
