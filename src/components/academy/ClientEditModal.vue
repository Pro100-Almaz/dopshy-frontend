<script setup lang="ts">
/**
 * Правка клиента академии: родитель (ФИО, телефон) и его дети (имя, дата рождения).
 * Телефон меняется во всех направлениях сразу, занятый номер сервер не примет.
 */
import { reactive, ref } from 'vue'

import { updateStudent, type AcademyStudent, type SportKey } from '@/services/academy'
import { updateClient } from '@/services/academySubscriptions'
import { apiFieldErrors, normalizeKzPhone } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import FormField from './FormField.vue'
import ModalFooter from './ModalFooter.vue'
import { input } from './ui'

const props = defineProps<{
  sport: SportKey
  phone: string
  parentName: string
  students: AcademyStudent[]
}>()
/** `changed` — часть правок уже сохранилась, список нужно перечитать. */
const emit = defineEmits<{ close: [changed: boolean]; saved: [] }>()

// Что сейчас на сервере: обновляем после каждого успешного запроса, чтобы
// повтор после ошибки не слал уже сохранённое на старый номер.
const saved = reactive({
  phone: props.phone,
  parentName: props.parentName,
  children: props.students.map((student) => ({
    id: student.id,
    name: student.name,
    birthDate: student.child_birth_date?.slice(0, 10) ?? '',
  })),
})
const form = reactive({
  phone: props.phone,
  parentName: props.parentName,
  children: saved.children.map((child) => ({ ...child })),
})

const errors = ref<Record<string, string>>({})
const error = ref('')
const saving = ref(false)
const changed = ref(false)

async function submit() {
  if (saving.value) return
  // Нетронутый номер не проверяем: иностранный не должен мешать другим правкам.
  const newPhone =
    form.phone.trim() === saved.phone.trim() ? saved.phone : normalizeKzPhone(form.phone)
  const next: Record<string, string> = {}
  if (!newPhone) next.new_phone = 'Нужно 11 цифр, например +7 701 123 45 67.'
  form.children.forEach((child) => {
    if (!child.name.trim()) next[`name-${child.id}`] = 'Введите имя.'
  })
  errors.value = next
  error.value = ''
  if (!newPhone || Object.keys(next).length) return

  saving.value = true
  try {
    const parentName = form.parentName.trim()
    const phoneChanged = newPhone !== saved.phone && newPhone !== normalizeKzPhone(saved.phone)
    if (phoneChanged || parentName !== saved.parentName) {
      await updateClient(props.sport, saved.phone, {
        ...(parentName !== saved.parentName ? { parent_name: parentName || null } : {}),
        ...(phoneChanged ? { new_phone: newPhone } : {}),
      })
      if (phoneChanged) saved.phone = form.phone = newPhone
      saved.parentName = parentName
      changed.value = true
    }
    for (const [index, child] of form.children.entries()) {
      const before = saved.children[index]
      const name = child.name.trim()
      if (name === before.name && child.birthDate === before.birthDate) continue
      await updateStudent(props.sport, child.id, {
        ...(name !== before.name ? { name } : {}),
        ...(child.birthDate !== before.birthDate
          ? { child_birth_date: child.birthDate || null }
          : {}),
      })
      saved.children[index] = { ...child, name }
      changed.value = true
    }
    emit('saved')
  } catch (e) {
    const { new_phone } = apiFieldErrors(e)
    if (new_phone) errors.value = { new_phone }
    else error.value = e instanceof Error ? e.message : 'Не удалось сохранить клиента.'
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('close', changed.value)
}
</script>

<template>
  <AcademyModal title="Изменить клиента" width="max-w-xl" @close="close">
    <form class="space-y-4" novalidate @submit.prevent="submit">
      <div class="grid gap-4 sm:grid-cols-2">
        <FormField id="client-name" label="ФИО родителя">
          <input id="client-name" v-model="form.parentName" type="text" :class="input" />
        </FormField>
        <FormField
          id="client-phone"
          label="Телефон"
          required
          :error="errors.new_phone"
          hint="Изменится во всех направлениях академии."
        >
          <input id="client-phone" v-model="form.phone" type="tel" :class="input" />
        </FormField>
      </div>
      <div
        v-for="child in form.children"
        :key="child.id"
        class="grid gap-4 border-t border-gray-200 pt-4 dark:border-gray-800 sm:grid-cols-2"
      >
        <FormField
          :id="`client-child-${child.id}`"
          label="Имя ребёнка"
          required
          :error="errors[`name-${child.id}`]"
        >
          <input
            :id="`client-child-${child.id}`"
            v-model="child.name"
            type="text"
            maxlength="40"
            :class="input"
          />
        </FormField>
        <FormField :id="`client-birth-${child.id}`" label="Дата рождения">
          <input
            :id="`client-birth-${child.id}`"
            v-model="child.birthDate"
            type="date"
            :class="input"
          />
        </FormField>
      </div>
      <ModalFooter submit-label="Сохранить" :saving="saving" :error="error" @cancel="close" />
    </form>
  </AcademyModal>
</template>
