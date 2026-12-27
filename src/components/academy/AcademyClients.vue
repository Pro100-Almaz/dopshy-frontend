<script setup lang="ts">
/** Клиент академии — это родитель: одна строка на телефон, под ней его дети. */
import { computed, onMounted, ref, watch } from 'vue'
import { Pencil, Search, Trash2, Users } from 'lucide-vue-next'

import ClientEditModal from './ClientEditModal.vue'
import StateBlock from './StateBlock.vue'
import StudentDeleteModal from './StudentDeleteModal.vue'
import { buttonGhost, buttonSecondary, buttonSize, inputSm, panel } from './ui'
import {
  formatPhone,
  listStudents,
  phoneDigits,
  type AcademyStudent,
  type SportKey,
} from '@/services/academy'
import { formatDay, normalizeKzPhone } from '@/utils/subscription'

const props = defineProps<{ sport: SportKey }>()

interface Client {
  key: string
  phone: string
  parentName: string
  students: AcademyStudent[]
}

const students = ref<AcademyStudent[]>([])
const loading = ref(true)
const loadError = ref('')
const query = ref('')
const editing = ref<Client | null>(null)
const deleting = ref<AcademyStudent | null>(null)

let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  editing.value = null
  deleting.value = null
  loading.value = true
  try {
    const next = await listStudents(props.sport)
    if (seq !== loadSeq) return
    students.value = next
    loadError.value = ''
  } catch (e) {
    if (seq !== loadSeq) return
    loadError.value = e instanceof Error ? e.message : 'Не удалось загрузить клиентов.'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}
onMounted(load)
watch(() => props.sport, load)

/** «+7…» и «8…» — один и тот же родитель. Без телефона каждый ребёнок отдельно. */
const clients = computed<Client[]>(() => {
  const byKey = new Map<string, Client>()
  for (const student of students.value) {
    const phone = student.parent_phone || ''
    const key = normalizeKzPhone(phone) || phone || `student-${student.id}`
    const client = byKey.get(key) ?? { key, phone, parentName: '', students: [] }
    client.parentName ||= student.parent_name ?? ''
    client.students.push(student)
    byKey.set(key, client)
  }
  return Array.from(byKey.values()).sort((a, b) =>
    (a.parentName || a.students[0].name).localeCompare(b.parentName || b.students[0].name, 'ru'),
  )
})

const filtered = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (!text) return clients.value
  const digits = phoneDigits(text)
  return clients.value.filter(
    (client) =>
      client.parentName.toLowerCase().includes(text) ||
      client.students.some((student) => student.name.toLowerCase().includes(text)) ||
      (digits.length > 1 && phoneDigits(client.phone).includes(digits)),
  )
})

const state = computed(() => {
  if (loading.value) return 'loading' as const
  if (loadError.value) return 'error' as const
  return filtered.value.length ? ('ready' as const) : ('empty' as const)
})

function onEditClosed(changed: boolean) {
  editing.value = null
  if (changed) void load()
}
</script>

<template>
  <div>
    <section :class="panel">
      <div class="border-b border-gray-200 px-5 py-4 dark:border-gray-800 sm:px-6">
        <div class="relative sm:w-72">
          <label class="sr-only" for="client-search">Поиск</label>
          <Search
            class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-gray-400"
            aria-hidden="true"
          />
          <input
            id="client-search"
            v-model="query"
            type="search"
            placeholder="Родитель, ребёнок, телефон"
            :class="[inputSm, 'pl-9']"
          />
        </div>
      </div>
      <StateBlock
        :state="state"
        :error="loadError"
        :rows="6"
        :empty-title="query ? 'Ничего не нашлось' : 'Клиентов пока нет'"
        empty-hint="Клиент появляется вместе с первым учеником."
        @retry="load"
      >
        <template #icon><Users class="h-5 w-5" aria-hidden="true" /></template>
        <ul class="divide-y divide-gray-100 dark:divide-gray-800/70">
          <li
            v-for="client in filtered"
            :key="client.key"
            class="flex flex-col gap-3 px-5 py-4 sm:px-6 md:flex-row md:items-start md:justify-between"
          >
            <div class="min-w-0 md:w-1/3">
              <p class="text-theme-sm font-semibold text-gray-900 dark:text-white">
                {{ client.parentName || 'ФИО родителя не указано' }}
              </p>
              <p class="mt-0.5 text-theme-xs tabular-nums text-gray-600 dark:text-gray-400">
                {{ client.phone ? formatPhone(client.phone) : 'Телефон не указан' }}
              </p>
            </div>
            <ul class="min-w-0 flex-1 space-y-1">
              <li
                v-for="student in client.students"
                :key="student.id"
                class="flex items-center gap-2 text-theme-sm text-gray-800 dark:text-gray-200"
              >
                <span class="min-w-0">
                  {{ student.name }}
                  <span class="text-theme-xs text-gray-600 dark:text-gray-400">
                    {{
                      student.child_birth_date
                        ? formatDay(student.child_birth_date)
                        : (student.birth_year ?? '')
                    }}
                  </span>
                </span>
                <button
                  type="button"
                  :aria-label="`Удалить: ${student.name}`"
                  title="Удалить навсегда"
                  :class="[buttonGhost, buttonSize.sm]"
                  @click="deleting = student"
                >
                  <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            </ul>
            <button
              v-if="client.phone"
              type="button"
              :class="[buttonSecondary, buttonSize.sm, 'self-start']"
              @click="editing = client"
            >
              <Pencil class="h-3.5 w-3.5" aria-hidden="true" />
              Изменить
            </button>
          </li>
        </ul>
      </StateBlock>
    </section>

    <ClientEditModal
      v-if="editing"
      :sport="sport"
      :phone="editing.phone"
      :parent-name="editing.parentName"
      :students="editing.students"
      @close="onEditClosed"
      @saved="load"
    />
    <StudentDeleteModal
      v-if="deleting"
      :sport="sport"
      :student-id="deleting.id"
      :student-name="deleting.name"
      @close="deleting = null"
      @done="load"
    />
  </div>
</template>
