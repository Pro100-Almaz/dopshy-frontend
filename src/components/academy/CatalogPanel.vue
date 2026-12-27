<script setup lang="ts">
/**
 * Справочник академии: типы абонементов, скидки или тренеры.
 * Записи не удаляются, а отключаются — на них ссылаются группы и абонементы.
 */
import { computed, onMounted, ref } from 'vue'
import { ListChecks, Pencil, Plus } from 'lucide-vue-next'

import type { SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import { discountTypes, subscriptionTypes, trainers } from '@/services/academySubscriptions'
import { apiFieldErrors } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import FormField from './FormField.vue'
import ModalFooter from './ModalFooter.vue'
import StateBlock from './StateBlock.vue'
import StatusPill from './StatusPill.vue'
import {
  buttonPrimary,
  buttonSecondary,
  buttonSize,
  input,
  panelHeader,
  panelHint,
  panelTitle,
  selectNative,
  td,
  th,
} from './ui'

type Row = { id: number; is_active: boolean } & Record<string, unknown>
type Value = string | number | boolean

interface Field {
  key: string
  label: string
  type: 'text' | 'number' | 'audience'
  min?: number
  optional?: boolean
  initial?: Value
  format?: (value: unknown) => string
}

// Родитель пересоздаёт панель по :key, поэтому справочник за жизнь компонента не меняется.
const props = defineProps<{ sport: SportKey; kind: 'types' | 'discounts' | 'trainers' }>()

const money = (value: unknown) => formatTenge(Number(value))
const AUDIENCE: Record<string, string> = { child: 'Дети', adult: 'Взрослые' }

const CONFIG = {
  types: {
    title: 'Типы абонементов',
    hint: 'Новая цена действует только для новых абонементов — уже оформленные не меняются.',
    add: 'Добавить тип',
    api: subscriptionTypes,
    fields: [
      { key: 'name', label: 'Название', type: 'text' },
      {
        key: 'audience',
        label: 'Для кого',
        type: 'audience',
        initial: 'child',
        format: (value) => AUDIENCE[String(value)] ?? '—',
      },
      { key: 'duration_months', label: 'Месяцев', type: 'number', min: 1, initial: 1 },
      { key: 'price', label: 'Цена, ₸', type: 'number', min: 0, format: money },
      { key: 'perks', label: 'Что входит', type: 'text', optional: true },
      { key: 'sort_order', label: 'Порядок в списке', type: 'number', min: 0, initial: 0 },
    ] as Field[],
  },
  discounts: {
    title: 'Скидки',
    hint: 'На сколько тенге уменьшается цена абонемента.',
    add: 'Добавить скидку',
    api: discountTypes,
    fields: [
      { key: 'name', label: 'Название', type: 'text' },
      { key: 'amount', label: 'Сумма, ₸', type: 'number', min: 1, format: money },
    ] as Field[],
  },
  trainers: {
    title: 'Тренеры',
    hint: 'Из этого списка выбирают тренера и помощника группы.',
    add: 'Добавить тренера',
    api: trainers,
    fields: [{ key: 'full_name', label: 'ФИО', type: 'text' }] as Field[],
  },
}
const config = CONFIG[props.kind]
const api = config.api as unknown as {
  list(sport: SportKey, includeInactive: boolean): Promise<Row[]>
  save(sport: SportKey, values: Record<string, unknown>, id?: number): Promise<void>
}

const rows = ref<Row[]>([])
const loading = ref(true)
const loadError = ref('')

const editing = ref<{ id?: number } | null>(null)
const form = ref<Record<string, Value>>({})
const errors = ref<Record<string, string>>({})
const formError = ref('')
const saving = ref(false)

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  return rows.value.length ? ('ready' as const) : ('empty' as const)
})

async function load() {
  loading.value = true
  try {
    rows.value = await api.list(props.sport, true)
    loadError.value = ''
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить справочник.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

function show(field: Field, row: Row): string {
  const value = row[field.key]
  if (value === null || value === undefined || value === '') return '—'
  return field.format ? field.format(value) : String(value)
}

function open(row?: Row) {
  form.value = { is_active: row ? row.is_active !== false : true }
  for (const field of config.fields) {
    form.value[field.key] = (row?.[field.key] as Value | null) ?? (row ? '' : (field.initial ?? ''))
  }
  errors.value = {}
  formError.value = ''
  editing.value = { id: row?.id }
}

function close() {
  if (!saving.value) editing.value = null
}

async function submit() {
  if (saving.value || !editing.value) return
  const next: Record<string, string> = {}
  const values: Record<string, unknown> = { is_active: form.value.is_active }
  for (const field of config.fields) {
    const raw = form.value[field.key]
    if (field.type === 'number') {
      if (!Number.isInteger(raw) || Number(raw) < (field.min ?? 0)) {
        next[field.key] = `Целое число не меньше ${field.min ?? 0}.`
      }
      values[field.key] = raw
    } else {
      const text = String(raw).trim()
      if (!text && !field.optional) next[field.key] = 'Заполните поле.'
      values[field.key] = text || null
    }
  }
  errors.value = next
  formError.value = ''
  if (Object.keys(next).length) return

  saving.value = true
  try {
    await api.save(props.sport, values, editing.value.id)
    editing.value = null
    await load()
  } catch (e) {
    errors.value = apiFieldErrors(e)
    if (!config.fields.some((field) => errors.value[field.key])) {
      formError.value = e instanceof Error ? e.message : 'Не удалось сохранить.'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <div :class="panelHeader">
      <div>
        <h2 :class="panelTitle">{{ config.title }}</h2>
        <p :class="panelHint">{{ config.hint }}</p>
      </div>
      <button type="button" :class="[buttonPrimary, buttonSize.sm]" @click="open()">
        <Plus class="h-3.5 w-3.5" aria-hidden="true" />
        {{ config.add }}
      </button>
    </div>

    <StateBlock
      :state="state"
      :error="loadError"
      :rows="4"
      empty-title="Справочник пуст"
      empty-hint="Добавьте первую запись — она сразу появится в формах."
      @retry="load"
    >
      <template #icon><ListChecks class="h-5 w-5" aria-hidden="true" /></template>
      <div class="overflow-x-auto">
        <table class="w-full">
          <thead>
            <tr class="border-b border-gray-200 dark:border-gray-800">
              <th v-for="field in config.fields" :key="field.key" :class="th">{{ field.label }}</th>
              <th :class="th">Статус</th>
              <th :class="th"><span class="sr-only">Действия</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="row.id"
              class="border-b border-gray-100 last:border-0 dark:border-gray-800/70"
            >
              <td
                v-for="field in config.fields"
                :key="field.key"
                :class="[td, 'text-theme-sm text-gray-900 dark:text-white']"
              >
                {{ show(field, row) }}
              </td>
              <td :class="td">
                <StatusPill :tone="row.is_active === false ? 'neutral' : 'pitch'">
                  {{ row.is_active === false ? 'Отключён' : 'Активен' }}
                </StatusPill>
              </td>
              <td :class="[td, 'text-right']">
                <button type="button" :class="[buttonSecondary, buttonSize.sm]" @click="open(row)">
                  <Pencil class="h-3.5 w-3.5" aria-hidden="true" />
                  Изменить
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </StateBlock>

    <AcademyModal
      v-if="editing"
      :title="editing.id === undefined ? config.add : 'Изменить запись'"
      @close="close"
    >
      <form class="space-y-4" novalidate @submit.prevent="submit">
        <FormField
          v-for="field in config.fields"
          :id="`catalog-${field.key}`"
          :key="field.key"
          :label="field.label"
          :required="!field.optional"
          :error="errors[field.key]"
        >
          <select
            v-if="field.type === 'audience'"
            :id="`catalog-${field.key}`"
            v-model="form[field.key]"
            :class="selectNative"
          >
            <option v-for="(label, value) in AUDIENCE" :key="value" :value="value">
              {{ label }}
            </option>
          </select>
          <input
            v-else-if="field.type === 'number'"
            :id="`catalog-${field.key}`"
            v-model.number="form[field.key]"
            type="number"
            inputmode="numeric"
            :min="field.min"
            step="1"
            :class="input"
          />
          <input
            v-else
            :id="`catalog-${field.key}`"
            v-model="form[field.key]"
            type="text"
            :class="input"
          />
        </FormField>
        <label class="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200">
          <input
            v-model="form.is_active"
            type="checkbox"
            class="h-4 w-4 rounded border-gray-300 text-pitch-700 dark:text-pitch-400 focus:ring-pitch-500"
          />
          Можно выбирать в формах
        </label>
        <ModalFooter submit-label="Сохранить" :saving="saving" :error="formError" @cancel="close" />
      </form>
    </AcademyModal>
  </div>
</template>
