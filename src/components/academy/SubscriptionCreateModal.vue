<script setup lang="ts">
/**
 * «Оформить абонемент»: порядок полей задан ТЗ (п. 13).
 *
 * Цену, скидку, итог и срок считает сервер (`quote`) при каждом изменении —
 * руками их не вводят. «Своя скидка» и дата начала (обе с причиной) — только у админа.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { LoaderCircle } from 'lucide-vue-next'

import {
  listGroups,
  listStudents,
  type AcademyGroup,
  type AcademyStudent,
  type SportKey,
} from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import {
  createSubscription,
  discountTypes,
  quoteSubscription,
  subscriptionTypes,
  type DiscountType,
  type PaymentMethod,
  type SubscriptionQuote,
  type SubscriptionType,
} from '@/services/academySubscriptions'
import { useAuthStore } from '@/stores/auth'
import { apiFieldErrors, formatDay } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import FormField from './FormField.vue'
import ModalFooter from './ModalFooter.vue'
import PaymentMethodField from './PaymentMethodField.vue'
import { buttonSecondary, buttonSize, input, selectNative } from './ui'

const props = defineProps<{
  sport: SportKey
  studentId: number
  /** Имя и группа — на случай, если ученика ещё нет в списке (только что с пробного). */
  studentName?: string
  groupId?: number | null
}>()
const emit = defineEmits<{ close: []; created: [] }>()

const auth = useAuthStore()

const students = ref<AcademyStudent[]>([])
const groups = ref<AcademyGroup[]>([])
const types = ref<SubscriptionType[]>([])
const discounts = ref<DiscountType[]>([])
const loading = ref(true)
const loadError = ref('')

const form = reactive({
  studentId: props.studentId,
  groupId: '' as number | '',
  typeId: '' as number | '',
  discount: '' as number | '' | 'custom',
  customAmount: '' as number | '',
  customReason: '',
  startDate: '',
  startReason: '',
  paymentMethod: 'kaspi_terminal' as PaymentMethod,
  comment: '',
})

const errors = ref<Record<string, string>>({})
const formError = ref('')
const saving = ref(false)

const quote = ref<SubscriptionQuote | null>(null)
const quoting = ref(false)
const quoteFailed = computed(() => priceRequest.value !== null && !quote.value && !quoting.value)

const student = computed(() => students.value.find((item) => item.id === form.studentId))
const studentName = computed(() => student.value?.name || props.studentName || '')
const selectedType = computed(() => types.value.find((item) => item.id === form.typeId))

const studentOptions = computed(() => {
  const list = students.value.map(({ id, name }) => ({ id, name }))
  if (!list.some((item) => item.id === props.studentId)) {
    list.push({ id: props.studentId, name: props.studentName || `Ученик №${props.studentId}` })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, 'ru'))
})

/** Бэкенд отдаёт строку на каждый день занятий — в списке группа нужна один раз. */
const groupOptions = computed(() => {
  const byId = new Map<number, string>()
  for (const group of groups.value) {
    if (group.is_active === false && group.group_id !== form.groupId) continue
    const trainer = group.trainer?.full_name || group.trainer_name
    byId.set(group.group_id, trainer ? `${group.group_name} · ${trainer}` : group.group_name)
  }
  return Array.from(byId, ([id, name]) => ({ id, name })).sort((a, b) =>
    a.name.localeCompare(b.name, 'ru'),
  )
})

/** У бокса детские и взрослые абонементы называются одинаково — разводим по группам. */
const typeGroups = computed(() =>
  [
    { label: 'Дети', items: types.value.filter((item) => item.audience === 'child') },
    { label: 'Взрослые', items: types.value.filter((item) => item.audience === 'adult') },
  ].filter((group) => group.items.length),
)

const pendingHint = computed(() =>
  student.value?.pending_renewal ||
  student.value?.current_subscription?.display_state === 'pending_payment'
    ? 'У ученика уже есть неоплаченный абонемент: сначала внесите оплату.'
    : '',
)

const termNote = computed(() => {
  if (form.startDate) return 'дата начала задана вручную'
  return quote.value?.is_renewal
    ? 'продление с окончания текущего абонемента'
    : 'считается с даты оплаты'
})

function applyStudentDefaults() {
  // Группа из props относится только к ученику, для которого открыли окно.
  const fallback = form.studentId === props.studentId ? props.groupId : null
  const assigned = Number(student.value?.assigned_group_id ?? fallback ?? 0)
  form.groupId = groups.value.some((group) => group.group_id === assigned) ? assigned : ''
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    ;[students.value, groups.value, types.value, discounts.value] = await Promise.all([
      listStudents(props.sport),
      listGroups(props.sport),
      subscriptionTypes.list(props.sport),
      discountTypes.list(props.sport),
    ])
    applyStudentDefaults()
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить данные для оформления.'
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => form.studentId, applyStudentDefaults)

// ── Расчёт цены ─────────────────────────────────────────────────────

const priceRequest = computed(() => {
  if (form.typeId === '') return null
  return {
    student_id: form.studentId,
    type_id: form.typeId,
    ...(form.startDate ? { start_date: form.startDate } : {}),
    ...(typeof form.discount === 'number' ? { discount_type_id: form.discount } : {}),
    ...(form.discount === 'custom' && Number(form.customAmount) > 0
      ? { custom_discount_amount: Number(form.customAmount) }
      : {}),
  }
})

let quoteTimer: number | undefined
let quoteSeq = 0

function requestQuote() {
  const request = priceRequest.value
  window.clearTimeout(quoteTimer)
  const seq = ++quoteSeq
  // Старую цену убираем сразу: оформить по устаревшей сводке нельзя.
  quote.value = null
  errors.value = {}
  formError.value = ''
  quoting.value = request !== null
  if (!request) return
  quoteTimer = window.setTimeout(async () => {
    try {
      const next = await quoteSubscription(props.sport, request)
      if (seq !== quoteSeq) return
      quote.value = next
    } catch (e) {
      if (seq === quoteSeq) showError(e, 'Не удалось рассчитать цену.')
    } finally {
      if (seq === quoteSeq) quoting.value = false
    }
  }, 250)
}
watch(priceRequest, requestQuote)
onBeforeUnmount(() => {
  window.clearTimeout(quoteTimer)
  quoteSeq += 1
})

// ── Сохранение ──────────────────────────────────────────────────────

const FIELDS = new Set([
  'student_id',
  'group_id',
  'type_id',
  'discount_type_id',
  'custom_discount_amount',
  'custom_discount_reason',
  'payment_method',
  'comment',
])

/** Этих полей у менеджера нет: ошибку о датах он увидит общей строкой. */
const START_FIELDS = new Set(['start_date', 'start_date_reason'])

function showError(e: unknown, fallback: string) {
  const fields = Object.entries(apiFieldErrors(e)).filter(
    ([field]) => FIELDS.has(field) || (auth.isAcademyAdmin && START_FIELDS.has(field)),
  )
  errors.value = Object.fromEntries(fields)
  formError.value = fields.length ? '' : e instanceof Error ? e.message : fallback
}

function validate(): boolean {
  const next: Record<string, string> = {}
  if (form.groupId === '') next.group_id = 'Выберите группу.'
  if (form.typeId === '') next.type_id = 'Выберите абонемент.'
  if (form.startDate && !form.startReason.trim()) {
    next.start_date_reason = 'Укажите причину: почему срок считается не с оплаты.'
  }
  if (form.discount === 'custom') {
    if (!(Number(form.customAmount) > 0)) next.custom_discount_amount = 'Укажите сумму скидки.'
    if (!form.customReason.trim()) next.custom_discount_reason = 'Укажите причину скидки.'
  }
  errors.value = next
  return !Object.keys(next).length
}

async function submit() {
  formError.value = ''
  if (saving.value || !validate()) return
  const request = priceRequest.value
  if (!request || !quote.value) return

  saving.value = true
  try {
    await createSubscription(props.sport, {
      ...request,
      group_id: Number(form.groupId),
      payment_method: form.paymentMethod,
      ...(form.discount === 'custom' ? { custom_discount_reason: form.customReason.trim() } : {}),
      ...(form.startDate ? { start_date_reason: form.startReason.trim() } : {}),
      ...(form.comment.trim() ? { comment: form.comment.trim() } : {}),
    })
    emit('created')
  } catch (e) {
    showError(e, 'Не удалось оформить абонемент.')
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('close')
}
</script>

<template>
  <AcademyModal title="Оформить абонемент" width="max-w-xl" @close="close">
    <div v-if="loading" class="flex justify-center py-12" aria-busy="true">
      <LoaderCircle class="h-6 w-6 animate-spin text-gray-500 dark:text-gray-400 motion-reduce:animate-none" />
      <span class="sr-only">Загружаем данные</span>
    </div>
    <p v-else-if="loadError" class="py-8 text-center text-theme-sm text-error-700 dark:text-error-400" role="alert">
      {{ loadError }}
      <button type="button" class="focus-ring ml-1 font-semibold underline" @click="load">
        Повторить
      </button>
    </p>

    <form v-else class="space-y-4" novalidate @submit.prevent="submit">
      <FormField
        id="sub-student"
        label="Ученик"
        required
        :error="errors.student_id"
        :hint="pendingHint"
      >
        <select id="sub-student" v-model="form.studentId" :class="selectNative">
          <option v-for="item in studentOptions" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select>
      </FormField>

      <FormField id="sub-group" label="Группа" required :error="errors.group_id">
        <select id="sub-group" v-model="form.groupId" :class="selectNative">
          <option value="" disabled>Выберите группу</option>
          <option v-for="item in groupOptions" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select>
      </FormField>

      <FormField
        id="sub-type"
        label="Тип абонемента"
        required
        :error="errors.type_id"
        :hint="selectedType?.perks ? `Включено: ${selectedType.perks}` : ''"
      >
        <select id="sub-type" v-model="form.typeId" :class="selectNative">
          <option value="" disabled>Выберите абонемент</option>
          <optgroup v-for="group in typeGroups" :key="group.label" :label="group.label">
            <option v-for="item in group.items" :key="item.id" :value="item.id">
              {{ item.name }} — {{ formatTenge(item.price) }}
            </option>
          </optgroup>
        </select>
      </FormField>

      <div class="grid gap-4 sm:grid-cols-2">
        <FormField id="sub-price" label="Цена">
          <output
            id="sub-price"
            class="flex h-11 items-center rounded-lg bg-gray-50 px-3 text-sm font-semibold tabular-nums text-gray-900 dark:bg-white/[0.04] dark:text-white"
          >
            {{ quoting ? 'Считаем…' : quote ? formatTenge(quote.base_price) : '—' }}
          </output>
        </FormField>

        <FormField id="sub-discount" label="Скидка" :error="errors.discount_type_id">
          <select id="sub-discount" v-model="form.discount" :class="selectNative">
            <option value="">Без скидки</option>
            <option v-for="item in discounts" :key="item.id" :value="item.id">
              {{ item.name }} −{{ formatTenge(item.amount) }}
            </option>
            <option v-if="auth.isAcademyAdmin" value="custom">Своя скидка…</option>
          </select>
        </FormField>
      </div>

      <div v-if="form.discount === 'custom'" class="grid gap-4 sm:grid-cols-2">
        <FormField
          id="sub-custom-amount"
          label="Сумма скидки, ₸"
          required
          :error="errors.custom_discount_amount"
        >
          <input
            id="sub-custom-amount"
            v-model.number="form.customAmount"
            type="number"
            min="1"
            step="1"
            :class="input"
          />
        </FormField>
        <FormField
          id="sub-custom-reason"
          label="Причина скидки"
          required
          :error="errors.custom_discount_reason"
        >
          <input
            id="sub-custom-reason"
            v-model="form.customReason"
            type="text"
            maxlength="500"
            :class="input"
          />
        </FormField>
      </div>

      <p v-if="quote" class="text-theme-sm text-gray-800 dark:text-gray-200">
        Срок: с {{ formatDay(quote.start_date) }} по {{ formatDay(quote.end_date) }}
        <span class="block text-theme-xs text-gray-600 dark:text-gray-400">{{ termNote }}</span>
      </p>

      <div v-if="auth.isAcademyAdmin" class="grid gap-4 sm:grid-cols-2">
        <FormField
          id="sub-start"
          label="Дата начала"
          :error="errors.start_date"
          hint="Для уже оплативших вне системы. Обычно не заполняют."
        >
          <input id="sub-start" v-model="form.startDate" type="date" :class="input" />
        </FormField>
        <FormField
          v-if="form.startDate"
          id="sub-start-reason"
          label="Причина"
          required
          :error="errors.start_date_reason"
        >
          <input
            id="sub-start-reason"
            v-model="form.startReason"
            type="text"
            maxlength="500"
            :class="input"
          />
        </FormField>
      </div>

      <PaymentMethodField
        v-model="form.paymentMethod"
        name="sub-payment"
        :error="errors.payment_method"
      />

      <FormField id="sub-comment" label="Комментарий" :error="errors.comment">
        <textarea
          id="sub-comment"
          v-model="form.comment"
          rows="2"
          maxlength="2000"
          :class="[input, 'h-auto py-2.5']"
        ></textarea>
      </FormField>

      <div
        class="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-theme-sm text-gray-800 dark:border-gray-800 dark:bg-white/[0.04] dark:text-gray-200"
        aria-live="polite"
      >
        <template v-if="quote && selectedType">
          {{ studentName }} · {{ selectedType.name }} · с {{ formatDay(quote.start_date) }} по
          {{ formatDay(quote.end_date) }}
          <span class="mt-0.5 block font-bold text-gray-900 dark:text-white">
            К оплате {{ formatTenge(quote.final_price) }}
            <span v-if="quote.discount_amount" class="font-normal text-gray-600 dark:text-gray-400">
              (скидка {{ formatTenge(quote.discount_amount) }})
            </span>
          </span>
        </template>
        <template v-else>
          {{ quoting ? 'Считаем сумму…' : 'Выберите абонемент — появятся срок и сумма.' }}
        </template>
      </div>

      <ModalFooter
        submit-label="Оформить"
        :saving="saving"
        :disabled="quoting || quoteFailed"
        :error="formError"
        @cancel="close"
      >
        <button
          v-if="quoteFailed"
          type="button"
          :class="[buttonSecondary, buttonSize.md]"
          @click="requestQuote"
        >
          Рассчитать ещё раз
        </button>
      </ModalFooter>
    </form>
  </AcademyModal>
</template>
