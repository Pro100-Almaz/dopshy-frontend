<script setup lang="ts">
/** Продление, заморозка, разморозка и отмена: причина обязательна, она уходит в историю. */
import { computed, ref } from 'vue'

import type { SportKey } from '@/services/academy'
import { runSubscriptionAction } from '@/services/academySubscriptions'
import { apiFieldErrors, formatDay, type TermAction } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import FormField from './FormField.vue'
import ModalFooter from './ModalFooter.vue'
import { input } from './ui'

const props = defineProps<{
  sport: SportKey
  subscriptionId: number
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
    hint: 'При разморозке срок сдвинется на число дней заморозки.',
  },
  unfreeze: {
    title: 'Разморозить абонемент',
    submit: 'Разморозить',
    hint: 'Дата окончания сдвинется на число дней заморозки.',
  },
  cancel: {
    title: 'Отменить абонемент',
    submit: 'Отменить абонемент',
    hint: 'Абонемент перестанет действовать. Вернуть его нельзя — только оформить новый.',
  },
}
const copy = computed(() => COPY[props.action])

const days = ref<number | ''>('')
const reason = ref('')
const errors = ref<Record<string, string>>({})
const error = ref('')
const saving = ref(false)

async function submit() {
  const next: Record<string, string> = {}
  const count = Number(days.value)
  if (props.action === 'extend' && !(Number.isInteger(count) && count >= 1 && count <= 90)) {
    next.days = 'Целое число от 1 до 90.'
  }
  if (!reason.value.trim()) next.reason = 'Укажите причину.'
  errors.value = next
  error.value = ''
  if (saving.value || Object.keys(next).length) return

  saving.value = true
  try {
    await runSubscriptionAction(props.sport, props.subscriptionId, props.action, {
      reason: reason.value.trim(),
      ...(props.action === 'extend' ? { days: count } : {}),
    })
    emit('done')
  } catch (e) {
    const { days: daysError, reason: reasonError } = apiFieldErrors(e)
    errors.value = { days: daysError ?? '', reason: reasonError ?? '' }
    if (!daysError && !reasonError) {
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
