<script setup lang="ts">
/**
 * Карточка ученика: данные, история абонементов с событиями, лента комментариев.
 * Комментарии только добавляются — править и удалять их нельзя (ТЗ).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { FileText, LoaderCircle, Paperclip } from 'lucide-vue-next'

import { formatPhone, type AcademyStudent, type SportKey } from '@/services/academy'
import { formatTenge } from '@/services/academyPayments'
import {
  addComment,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TYPES,
  fetchAttachment,
  listComments,
  listStudentSubscriptions,
  PAYMENT_METHOD_LABELS,
  type StudentComment,
  type Subscription,
  type SubscriptionEvent,
} from '@/services/academySubscriptions'
import { pluralize } from '@/utils/plural'
import { formatDay, stateMeta } from '@/utils/subscription'
import AcademyModal from './AcademyModal.vue'
import StatusPill from './StatusPill.vue'
import { buttonPrimary, buttonSecondary, buttonSize, input } from './ui'

const props = defineProps<{ sport: SportKey; student: AcademyStudent; groupName?: string }>()
defineEmits<{ close: [] }>()

const subscriptions = ref<Subscription[]>([])
const comments = ref<StudentComment[]>([])
const subscriptionsError = ref('')
const commentsError = ref('')
const loading = ref(true)

const text = ref('')
const file = ref<File | null>(null)
const fileInput = ref<HTMLInputElement>()
const saving = ref(false)
const formError = ref('')

const messageOf = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

async function loadSubscriptions() {
  try {
    subscriptions.value = await listStudentSubscriptions(props.sport, props.student.id)
    subscriptionsError.value = ''
  } catch (e) {
    subscriptionsError.value = messageOf(e, 'Не удалось загрузить абонементы.')
  }
}

async function loadComments() {
  try {
    comments.value = await listComments(props.sport, props.student.id)
    commentsError.value = ''
  } catch (e) {
    commentsError.value = messageOf(e, 'Не удалось загрузить комментарии.')
  }
}

onMounted(async () => {
  await Promise.all([loadSubscriptions(), loadComments()])
  loading.value = false
})

const facts = computed(() => [
  ['Группа', props.groupName || 'Не назначена'],
  [
    'Дата рождения',
    props.student.child_birth_date
      ? formatDay(props.student.child_birth_date)
      : props.student.birth_year || '—',
  ],
  ['Родитель', props.student.parent_name || '—'],
  ['Телефон', formatPhone(props.student.parent_phone ?? '')],
])

const moment = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Almaty',
})
function formatMoment(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : moment.format(date)
}

const methodOf = (event: SubscriptionEvent) =>
  event.payment_method ? PAYMENT_METHOD_LABELS[event.payment_method] : ''

function eventText(event: SubscriptionEvent): string {
  const days = event.days ? ` на ${pluralize(event.days, 'день', 'дня', 'дней')}` : ''
  const dates =
    event.old_end_date && event.new_end_date && event.old_end_date !== event.new_end_date
      ? `: ${formatDay(event.old_end_date)} → ${formatDay(event.new_end_date)}`
      : ''
  switch (event.kind) {
    case 'created':
      return 'Оформлен'
    case 'payment_confirmed':
      return ['Оплата внесена', event.amount ? formatTenge(event.amount) : '', methodOf(event)]
        .filter(Boolean)
        .join(' · ')
    case 'extended':
      return `Продлён${days}${dates}`
    case 'frozen':
      return event.from_date && event.to_date
        ? `Заморожен с ${formatDay(event.from_date)} по ${formatDay(event.to_date)}${dates && `, окончание${dates}`}`
        : `Заморожен${dates}`
    case 'dates_edited':
      return `Изменена дата окончания${dates}`
    case 'cancelled':
      return 'Отменён'
    default:
      return event.kind
  }
}

// ── Новый комментарий ───────────────────────────────────────────────

function pickFile(event: Event) {
  const picked = (event.target as HTMLInputElement).files?.[0] ?? null
  formError.value = ''
  file.value = null
  if (!picked) return
  if (!ATTACHMENT_TYPES.includes(picked.type)) {
    formError.value = 'Можно приложить фото (JPEG, PNG, WEBP) или PDF.'
  } else if (picked.size > ATTACHMENT_MAX_BYTES) {
    formError.value = 'Файл больше 5 МБ. Выберите файл поменьше.'
  } else {
    file.value = picked
    return
  }
  clearFile()
}

function clearFile() {
  file.value = null
  if (fileInput.value) fileInput.value.value = ''
}

async function submit() {
  if (saving.value) return
  if (!text.value.trim()) {
    formError.value = 'Напишите комментарий.'
    return
  }
  saving.value = true
  formError.value = ''
  try {
    await addComment(props.sport, props.student.id, text.value.trim(), file.value)
    text.value = ''
    clearFile()
    await loadComments()
  } catch (e) {
    formError.value = messageOf(e, 'Не удалось добавить комментарий.')
  } finally {
    saving.value = false
  }
}

// ── Файлы ───────────────────────────────────────────────────────────
// Ручка требует токен, поэтому <img src> на неё не навесить: качаем blob по клику.

const previews = ref<Record<number, string>>({})
const openingId = ref<number | null>(null)

async function openAttachment(comment: StudentComment) {
  if (!comment.attachment || openingId.value !== null || previews.value[comment.id]) return
  openingId.value = comment.id
  commentsError.value = ''
  try {
    const url = URL.createObjectURL(await fetchAttachment(props.sport, comment.id))
    if (comment.attachment.mime.startsWith('image/')) {
      previews.value = { ...previews.value, [comment.id]: url }
      return
    }
    const link = document.createElement('a')
    link.href = url
    link.download = comment.attachment.name
    link.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    commentsError.value = messageOf(e, 'Не удалось открыть файл.')
  } finally {
    openingId.value = null
  }
}
onBeforeUnmount(() => Object.values(previews.value).forEach((url) => URL.revokeObjectURL(url)))

const heading = 'mb-3 text-theme-sm font-semibold text-gray-900 dark:text-white'
const muted = 'text-theme-xs text-gray-600 dark:text-gray-400'
</script>

<template>
  <AcademyModal :title="student.name || 'Без имени'" width="max-w-2xl" @close="$emit('close')">
    <dl class="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
      <div v-for="[name, value] in facts" :key="name">
        <dt :class="muted">{{ name }}</dt>
        <dd class="mt-0.5 break-words text-theme-sm text-gray-900 dark:text-white">{{ value }}</dd>
      </div>
    </dl>

    <div v-if="loading" class="flex justify-center py-12" aria-busy="true">
      <LoaderCircle class="h-6 w-6 animate-spin text-gray-500 dark:text-gray-400 motion-reduce:animate-none" />
      <span class="sr-only">Загружаем карточку</span>
    </div>

    <template v-else>
      <section class="mt-6 border-t border-gray-200 pt-5 dark:border-gray-800">
        <h3 :class="heading">Абонементы</h3>
        <p v-if="subscriptionsError" class="text-theme-sm text-error-700 dark:text-error-400" role="alert">
          {{ subscriptionsError }}
        </p>
        <p v-else-if="!subscriptions.length" :class="muted">Абонементов ещё не было.</p>
        <ul v-else class="space-y-3">
          <li
            v-for="item in subscriptions"
            :key="item.id"
            class="rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-800"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-theme-sm font-semibold text-gray-900 dark:text-white">
                {{ item.type_name }} · {{ formatDay(item.start_date) }}–{{
                  formatDay(item.end_date)
                }}
                <span v-if="item.status === 'pending_payment'" class="font-normal">
                  (предварительно)
                </span>
              </p>
              <StatusPill :tone="stateMeta(item.display_state).tone">
                {{ stateMeta(item.display_state).label }}
              </StatusPill>
            </div>
            <p :class="[muted, 'mt-1']">
              {{ formatTenge(item.final_price) }}
              <template v-if="item.discount_amount">
                (цена {{ formatTenge(item.base_price) }}, скидка
                {{ formatTenge(item.discount_amount)
                }}{{
                  item.discount_name || item.custom_discount_reason
                    ? ` — ${item.discount_name || item.custom_discount_reason}`
                    : ''
                }})
              </template>
              · {{ PAYMENT_METHOD_LABELS[item.payment_method] ?? item.payment_method }}
              <template v-if="item.group_name"> · {{ item.group_name }}</template>
            </p>
            <ol
              v-if="item.events?.length"
              class="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800"
            >
              <li v-for="event in item.events" :key="event.id" class="text-theme-xs">
                <span class="text-gray-900 dark:text-white">{{ eventText(event) }}</span>
                <span v-if="event.reason" class="text-gray-700 dark:text-gray-300">
                  — {{ event.reason }}
                </span>
                <span class="block text-gray-600 dark:text-gray-400">
                  {{ event.actor_name || event.actor_email || 'Система' }} ·
                  {{ formatMoment(event.created_at) }}
                </span>
              </li>
            </ol>
          </li>
        </ul>
      </section>

      <section class="mt-6 border-t border-gray-200 pt-5 dark:border-gray-800">
        <h3 :class="heading">Комментарии</h3>
        <form novalidate @submit.prevent="submit">
          <label class="sr-only" for="comment-text">Новый комментарий</label>
          <textarea
            id="comment-text"
            v-model="text"
            rows="2"
            maxlength="2000"
            placeholder="Например: болеет, принесли справку"
            :class="[input, 'h-auto py-2.5']"
          ></textarea>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <label
              :class="[
                buttonSecondary,
                buttonSize.sm,
                'cursor-pointer focus-within:ring-2 focus-within:ring-pitch-500',
              ]"
            >
              <Paperclip class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="max-w-[14rem] truncate">{{ file?.name ?? 'Приложить файл' }}</span>
              <input
                ref="fileInput"
                type="file"
                class="sr-only"
                :accept="ATTACHMENT_TYPES.join(',')"
                @change="pickFile"
              />
            </label>
            <button
              v-if="file"
              type="button"
              class="focus-ring rounded text-theme-xs underline"
              @click="clearFile"
            >
              Убрать файл
            </button>
            <button
              type="submit"
              :class="[buttonPrimary, buttonSize.sm, 'ml-auto']"
              :disabled="saving"
            >
              <LoaderCircle
                v-if="saving"
                class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              Добавить
            </button>
          </div>
          <p v-if="formError" class="mt-2 text-theme-xs text-error-700 dark:text-error-400" role="alert">
            {{ formError }}
          </p>
        </form>

        <p v-if="commentsError" class="mt-4 text-theme-sm text-error-700 dark:text-error-400" role="alert">
          {{ commentsError }}
        </p>
        <p v-else-if="!comments.length" :class="[muted, 'mt-4']">Комментариев пока нет.</p>
        <ul class="mt-4 divide-y divide-gray-100 dark:divide-gray-800">
          <li v-for="comment in comments" :key="comment.id" class="py-3">
            <p :class="muted">
              {{ comment.author_name || 'Без автора' }} · {{ formatMoment(comment.created_at) }}
            </p>
            <p
              class="mt-1 whitespace-pre-wrap break-words text-theme-sm text-gray-900 dark:text-white"
            >
              {{ comment.text }}
            </p>
            <img
              v-if="previews[comment.id]"
              :src="previews[comment.id]"
              :alt="comment.attachment?.name"
              class="mt-2 max-h-96 rounded-lg"
            />
            <button
              v-else-if="comment.attachment"
              type="button"
              :class="[buttonSecondary, buttonSize.sm, 'mt-2']"
              :disabled="openingId === comment.id"
              @click="openAttachment(comment)"
            >
              <FileText class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="max-w-[16rem] truncate">{{ comment.attachment.name }}</span>
            </button>
          </li>
        </ul>
      </section>
    </template>
  </AcademyModal>
</template>
