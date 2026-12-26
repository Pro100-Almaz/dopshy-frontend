<script setup lang="ts">
/** Удаление навсегда. Есть оплаты — сервер откажет менеджеру, тогда предлагаем архив. */
import { ref } from 'vue'

import type { SportKey } from '@/services/academy'
import { deleteStudent, setStudentArchived } from '@/services/academySubscriptions'
import { ApiError } from '@/services/api'
import AcademyModal from './AcademyModal.vue'
import ModalFooter from './ModalFooter.vue'
import { buttonPrimary, buttonSize } from './ui'

const props = defineProps<{
  sport: SportKey
  studentId: number
  studentName: string
  archived?: boolean
}>()
const emit = defineEmits<{ close: []; done: [] }>()

const saving = ref(false)
const error = ref('')
const offerArchive = ref(false)

async function run(action: () => Promise<void>) {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    await action()
    emit('done')
  } catch (e) {
    offerArchive.value =
      !props.archived && e instanceof ApiError && e.code === 'STUDENT_HAS_PAYMENTS'
    error.value = e instanceof Error ? e.message : 'Не удалось удалить ученика.'
  } finally {
    saving.value = false
  }
}

function close() {
  if (!saving.value) emit('close')
}
</script>

<template>
  <AcademyModal title="Удалить навсегда?" :subtitle="studentName" @close="close">
    <form @submit.prevent="run(() => deleteStudent(sport, studentId))">
      <p class="text-theme-sm text-gray-700 dark:text-gray-300">
        Вместе с учеником сотрутся его абонементы, комментарии и файлы. Восстановить их нельзя. Если
        ученик просто перестал ходить — отправьте его в архив.
      </p>
      <ModalFooter submit-label="Удалить" danger :saving="saving" :error="error" @cancel="close">
        <button
          v-if="offerArchive"
          type="button"
          :class="[buttonPrimary, buttonSize.md]"
          :disabled="saving"
          @click="run(() => setStudentArchived(sport, studentId, true))"
        >
          В архив
        </button>
      </ModalFooter>
    </form>
  </AcademyModal>
</template>
