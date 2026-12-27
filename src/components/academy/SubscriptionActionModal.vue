<script setup lang="ts">
/** Продление, заморозка и отмена: причина обязательна, она уходит в историю. */
import { computed, ref } from 'vue'

import type { SportKey } from '@/services/academy'
import { runSubscriptionAction } from '@/services/academySubscriptions'
import {
  apiFieldErrors,
  formatDay,
  freezeShift,
  todayInAlmaty,
  type TermAction,
} from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import FormField from './FormField.vue'
import ModalFooter from './ModalFooter.vue'
import { input } from './ui'

const props = defineProps<{
  sport: SportKey
  subscriptionId: number
  startDate: string
  endDate: string
  studentName: string
  action: TermAction | 'cancel'
}>()
const emit = defineEmits<{ close: []; done: [] }>()

const COPY = {
  extend: { title: 'Продлить абонемент', submit: 'Продлить', hint: '' },
  freeze: {
    title: 'Заморозить абонемент',
    submit: 'Заморозить',
    hint: 'Справку можно приложить комментарием в карточке ученика.',
  },
  cancel: {
    title: 'Отменить абонемент',
    submit: 'Отменить абонемент',
    hint: 'Абонемент перестанет действовать. Вернуть его нельзя — только оформить новый.',
  },
}
const copy = computed(() => COPY[props.action])

const days = ref<number | ''>('')
const start = props.startDate.slice(0, 10)
const end = props.endDate.slice(0, 10)
const today = todayInAlmaty()
const fromDate = ref(today >= start && today <= end ? today : '')
const toDate = ref('')
const reason = ref('')
const errors = ref<Record<string, string>>({})
const error = ref('')
const saving = ref(false)

const shift = computed(() => freezeShift(fromDate.value, toDate.value, props.endDate))

function validate(): Record<string, string> {
  const next: Record<string, string> = {}
  const count = Number(days.value)
  if (props.action === 'extend' && !(Number.isInteger(count) && count >= 1 && count <= 90)) {
    next.days = 'Целое число от 1 до 90.'
  }
  if (props.action === 'freeze') {
    if (!fromDate.value) next.from_date = 'Укажите первый день.'
    else if (fromDate.value < start || fromDate.value > end) {
      next.from_date = `Дата должна быть в сроке абонемента: ${formatDay(start)}–${formatDay(end)}.`
    }
    if (!toDate.value) next.to_date = 'Укажите последний день.'
    else if (fromDate.value && toDate.value < fromDate.value) {
      next.to_date = 'Не раньше первого дня.'
    }
  }
  if (!reason.value.trim()) next.reason = 'Укажите причину.'
  return next
}

const FIELDS = ['days', 'from_date', 'to_date', 'reason']

async function submit() {
  if (saving.value) return
  errors.value = validate()
  error.value = ''
  if (Object.keys(errors.value).length) return

  saving.value = true
  try {
    await runSubscriptionAction(props.sport, props.subscriptionId, props.action, {
      reason: reason.value.trim(),
      ...(props.action === 'extend' ? { days: Number(days.value) } : {}),
      ...(props.action === 'freeze' ? { from_date: fromDate.value, to_date: toDate.value } : {}),
    })
    emit('done')
  } catch (e) {
    errors.value = apiFieldErrors(e)
    if (!FIELDS.some((field) => errors.value[field])) {
      error.value = e instanceof Error ? e.message : 'Не удалось сохранить изменение.'
    }
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('close')
}
</script>

<template>
  <AcademyModal
    :title="copy.title"
    :subtitle="`${studentName} · до ${formatDay(endDate)}`"
    @close="close"
  >
    <form class="space-y-4" novalidate @submit.prevent="submit">
      <p v-if="copy.hint" class="text-theme-sm text-gray-600 dark:text-gray-400">{{ copy.hint }}</p>
      <FormField
        v-if="action === 'extend'"
        id="term-days"
        label="На сколько дней"
        required
        :error="errors.days"
      >
        <input
          id="term-days"
          v-model.number="days"
          type="number"
          inputmode="numeric"
          min="1"
          max="90"
          step="1"
          :class="input"
        />
      </FormField>
      <template v-if="action === 'freeze'">
        <div class="grid gap-4 sm:grid-cols-2">
          <FormField id="term-from" label="С" required :error="errors.from_date">
            <input
              id="term-from"
              v-model="fromDate"
              type="date"
              :min="start"
              :max="end"
              :class="input"
            />
          </FormField>
          <FormField id="term-to" label="По" required :error="errors.to_date">
            <input
              id="term-to"
              v-model="toDate"
              type="date"
              :min="fromDate || start"
              :class="input"
            />
          </FormField>
        </div>
        <p v-if="shift" class="text-theme-sm text-gray-800 dark:text-gray-200" aria-live="polite">
          Окончание сдвинется на {{ shift.days }} дн. → {{ formatDay(shift.endDate) }}
        </p>
      </template>
      <FormField id="term-reason" label="Причина" required :error="errors.reason">
        <textarea
          id="term-reason"
          v-model="reason"
          rows="3"
          maxlength="500"
          :class="[input, 'h-auto py-2.5']"
        ></textarea>
      </FormField>
      <ModalFooter
        :submit-label="copy.submit"
        :danger="action === 'cancel'"
        :saving="saving"
        :error="error"
        @cancel="close"
      />
    </form>
  </AcademyModal>
</template>
